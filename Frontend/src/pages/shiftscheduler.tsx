// ShiftScheduler.tsx  —  UPDATED

import * as React from "react";
import { useMemo, useState, useEffect } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { z } from "zod";
import {
  Loader2,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  AlertTriangle,
  Settings, // ⬅️ add
  Users, // ⬅️ add
  Clock,
} from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  startOfDay,
  addDays,
  endOfMonth,
  format,
  getDay,
  getDate,
  isBefore,
  isSameMonth,
  parseISO,
  parse, // ⬅️ add
  setMonth,
  startOfMonth,
  endOfMonth as dfEndOfMonth,
} from "date-fns";
import { Calendar } from "@/components/ui/calendar";

// UI
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/sonner";
import { getMetaData } from "@/services/meta";
import type { Shift as ParentShift } from "@/pages/Shifts";

function TimePicker({
  value,
  onChange,
}: {
  value?: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);

  // Generate 24h time slots in 30min intervals
  const times = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += 30) {
      times.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn(
            "w-full justify-start text-left font-normal",
            !value && "text-muted-foreground"
          )}
        >
          {value || "Pick a time"}
          <Clock className="ml-auto h-4 w-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-2 max-h-64 overflow-y-auto w-32">
        <div className="grid grid-cols-1 gap-1">
          {times.map((t) => (
            <Button
              key={t}
              variant={t === value ? "default" : "ghost"}
              size="sm"
              className="w-full justify-start"
              onClick={() => {
                onChange(t);
                setOpen(false);
              }}
            >
              {t}
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* =====================
   Types & Helpers
===================== */
const today = startOfDay(new Date());

type ToggleMode = "inherit" | "on" | "off";
type ServiceFEType = "hourly" | "perVisit";
type ServiceAPIType = "per-hour" | "per-visit";

// add below your other helpers (pricing helpers section is fine)
const rateSuffix = (t: ServiceFEType) => (t === "hourly" ? "/hr" : "/visit");
const money = (n: number) => `£${Number(n || 0).toFixed(2)}`;

type ServiceAPI = {
  _id: string;
  serviceName: string;
  serviceType: ServiceAPIType;
  description?: string;
  // cost is NOT used for math now (site/officer specific),
  // but may still exist in API; we ignore it in calculations.
  cost?: number;
  serviceKey?: string; // if your API already supplies a key
};

type ServiceFE = {
  _id: string;
  serviceName: string;
  serviceType: ServiceFEType;
  description?: string;
  serviceKey: string;
};

type RateRow = {
  serviceKey: string;
  label: string;
  currency: string;
  rate: number;
};

type SiteAPI = {
  _id: string;
  siteName: string;
  serviceRates?: RateRow[]; // used for site pricing
};

type OfficerAPI = {
  _id: string;
  staffName: string;
  serviceRates?: RateRow[]; // used for officer pricing
};

// demo (for conflict badge)
const existingShifts: Array<{
  date: string;
  officerName: string;
  start: string;
  end: string;
}> = [];

/* =====================
   Schema
===================== */

const officerAssignmentSchema = z.object({
  officerId: z.string().min(1, "Officer is required"),
  officerName: z.string().min(1, "Officer name required"),
  startTime: z.string(), // "HH:mm"
  endTime: z.string(),
});

const patternSchema = z.object({
  frequency: z.enum(["daily", "weekly", "monthly"]),
  startDate: z.string().min(1), // ISO "yyyy-MM-dd"
  endDate: z.string().min(1), // ISO "yyyy-MM-dd"
  weeklyByDays: z.array(z.number().int().min(0).max(6)).optional(),
  monthlyMode: z.enum(["byDate", "byOrdinal"]).optional(),
  byDates: z.array(z.number().int().min(1).max(31)).optional(),
  byOrdinal: z
    .object({
      ordinal: z.enum(["1", "2", "3", "4", "last"]),
      weekday: z.number().int().min(0).max(6),
    })
    .optional(),
  exclusions: z.array(z.string()).optional(),
  assignmentMode: z.enum(["fixed", "roundRobin", "balanced"]).default("fixed"),
  defaultStart: z.string().min(1), // "HH:mm" (24h)
  defaultEnd: z.string().min(1),
  applyDefaultsToAll: z.boolean().default(true),
});

const occurrenceEntrySchema = z.object({
  officerId: z.string(),
  officerName: z.string(),
  start: z.string(), // "HH:mm"
  end: z.string(),
  durationMin: z.number(),
  durationHours: z.number(),
  dayCostOfficer: z.number(), // cost by officer rate
});

const occurrenceSchema = z.object({
  date: z.string(),
  entries: z.array(occurrenceEntrySchema),
  status: z
    .enum(["not-started", "in-progress", "completed"])
    .default("not-started"),

  enableCheckCall: z.boolean().optional(),
  enablePatrolScan: z.boolean().optional(),
  ownerCanViewShiftLog: z.boolean().optional(),

  // NEW: accept server-computed effective flags
  effectiveEnableCheckCall: z.boolean().optional(),
  effectiveEnablePatrolScan: z.boolean().optional(),
  effectiveOwnerCanViewShiftLog: z.boolean().optional(),
});

const shiftSchema = z.object({
  // order: Service -> Site -> Officers
  serviceId: z.string().min(1, "Service is required"),
  siteId: z.string().min(1, "Site is required"),
  date: z.string().min(1, "Date is required"), // first day (for reference)
  officers: z.array(officerAssignmentSchema).min(1, "At least one officer"),
  pattern: patternSchema,
  occurrences: z.array(occurrenceSchema).min(1, "No dates generated"),
  status: z
    .enum(["scheduled", "in-progress", "completed"])
    .default("scheduled"),

  // NEW toggles
  enableCheckCall: z.boolean().default(true),
  enablePatrolScan: z.boolean().default(true),
  ownerCanViewShiftLog: z.boolean().default(true),
});

type FormShift = z.infer<typeof shiftSchema>;

/* =====================
   Date/Time helpers
===================== */

function hhmmToMinutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}
function datesBetweenISO(startISO: string, endISO: string): string[] {
  const start = parseISO(startISO);
  const end = parseISO(endISO);
  const out: string[] = [];
  for (let d = new Date(start); !isBefore(end, d); d = addDays(d, 1)) {
    out.push(format(d, "yyyy-MM-dd"));
  }
  return out;
}
const fmtUK = (iso: string) => {
  const d = parseISO(iso);
  return format(d, "dd/MM/yyyy"); // ⬅️ dd/mm/yyyy
};

/* =====================
   Pricing helpers
===================== */

function normalizeServiceType(t: ServiceAPIType): ServiceFEType {
  return t === "per-hour" ? "hourly" : "perVisit";
}
function keyFromName(name: string) {
  return name.toLowerCase().replace(/\s+/g, "-");
}
function findRate(
  rows: RateRow[] | undefined,
  serviceKey: string
): RateRow | undefined {
  return (rows || []).find((r) => r.serviceKey === serviceKey);
}

function computeOfficerCostByRate(
  serviceType: ServiceFEType,
  officerRate: number | undefined,
  start: string,
  end: string
) {
  const durationMin = Math.max(0, hhmmToMinutes(end) - hhmmToMinutes(start));
  const durationHours = Number((durationMin / 60).toFixed(2));
  const rate = Number(officerRate || 0);
  const cost =
    serviceType === "hourly"
      ? Number((durationHours * rate).toFixed(2))
      : durationMin > 0
      ? rate
      : 0;
  return { durationMin, durationHours, cost };
}

const timeOptions = Array.from({ length: 24 * 4 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, "0");
  const m = String((i % 4) * 15).padStart(2, "0"); // 15-min intervals
  return `${h}:${m}`;
});

/* =====================
   Distribution / Preview
===================== */

function generateDates(pattern: z.infer<typeof patternSchema>) {
  const all = datesBetweenISO(pattern.startDate, pattern.endDate);
  if (pattern.frequency === "daily") return all;

  if (pattern.frequency === "weekly") {
    const want = new Set((pattern.weeklyByDays ?? []).map(Number));
    return all.filter((iso) => want.has(getDay(parseISO(iso))));
  }

  // monthly
  if (pattern.monthlyMode === "byDate") {
    const want = new Set(pattern.byDates ?? []);
    return all.filter((iso) => want.has(getDate(parseISO(iso))));
  } else {
    if (!pattern.byOrdinal) return [];
    const out: string[] = [];
    const start = parseISO(pattern.startDate);
    const end = parseISO(pattern.endDate);
    let cursor = startOfMonth(start);
    while (!isBefore(end, cursor)) {
      const ymStart = startOfMonth(cursor);
      const ymEnd = dfEndOfMonth(cursor);
      const days = datesBetweenISO(
        format(ymStart, "yyyy-MM-dd"),
        format(ymEnd, "yyyy-MM-dd")
      )
        .map((s) => parseISO(s))
        .filter((d) => getDay(d) === pattern.byOrdinal!.weekday);

      let target: Date | undefined;
      if (pattern.byOrdinal.ordinal === "last") target = days[days.length - 1];
      else target = days[Number(pattern.byOrdinal.ordinal) - 1];

      if (target) {
        const tISO = format(target, "yyyy-MM-dd");
        const t = parseISO(tISO);
        if (!isBefore(t, start) && !isBefore(end, t)) out.push(tISO);
      }
      cursor = setMonth(cursor, cursor.getMonth() + 1);
    }
    return out;
  }
}

function distributeOfficers(
  dates: string[],
  pattern: z.infer<typeof patternSchema>,
  selectedOfficerIds: string[],
  selectedService: ServiceFE | undefined,
  officersList: OfficerAPI[]
): z.infer<typeof occurrenceSchema>[] {
  if (!selectedOfficerIds.length) return [];

  const idTo = Object.fromEntries(
    officersList.map((o) => [
      o._id,
      { name: o.staffName, rates: o.serviceRates || [] },
    ])
  );
  const counts: Record<string, number> = Object.fromEntries(
    selectedOfficerIds.map((id) => [id, 0])
  );
  let idx = 0;

  const serviceKey = selectedService?.serviceKey ?? "";

  return dates.map((date) => {
    let todays: string[] = [];

    if (pattern.assignmentMode === "fixed") {
      todays = selectedOfficerIds;
      todays.forEach((id) => (counts[id] += 1));
    } else if (pattern.assignmentMode === "roundRobin") {
      const id = selectedOfficerIds[idx % selectedOfficerIds.length];
      todays = [id];
      counts[id] += 1;
      idx++;
    } else {
      const least = [...selectedOfficerIds].sort(
        (a, b) => counts[a] - counts[b]
      )[0];
      todays = [least];
      counts[least] += 1;
    }

    const start = pattern.defaultStart;
    const end = pattern.defaultEnd;

    const entries = todays.map((id) => {
      const name = idTo[id]?.name ?? id;
      const officerRateRow = findRate(idTo[id]?.rates, serviceKey);
      const { durationMin, durationHours, cost } = computeOfficerCostByRate(
        selectedService?.serviceType || "hourly",
        officerRateRow?.rate,
        start,
        end
      );
      return {
        officerId: id,
        officerName: name,
        start,
        end,
        durationMin,
        durationHours,
        dayCostOfficer: cost,
      };
    });

    return { date, entries, status: "not-started" as const };
  });
}

function conflictCheck(occ: z.infer<typeof occurrenceSchema>[]) {
  const conflicts: Array<{ date: string; officerName: string }> = [];
  for (const o of occ) {
    for (const e of o.entries) {
      const hit = existingShifts.find(
        (p) => p.date === o.date && p.officerName === e.officerName
      );
      if (hit) conflicts.push({ date: o.date, officerName: e.officerName });
    }
  }
  return conflicts;
}

/* =====================
   Component
===================== */

type Props = {
  isDialogOpen: boolean;
  setIsDialogOpen: (v: boolean) => void;
  onSave: (payload: ParentShift) => Promise<void> | void;
  initialData?: ParentShift | null;
};

const DEFAULT_VALUES: FormShift = {
  // order: service -> site
  serviceId: "",
  siteId: "",
  date: format(new Date(), "yyyy-MM-dd"),
  status: "scheduled",
  enableCheckCall: true,
  enablePatrolScan: true,
  ownerCanViewShiftLog: true,
  officers: [
    { officerId: "", officerName: "", startTime: "09:00", endTime: "17:00" },
  ],
  pattern: {
    frequency: "daily",
    startDate: format(new Date(), "yyyy-MM-dd"),
    endDate: format(endOfMonth(new Date()), "yyyy-MM-dd"),
    weeklyByDays: [1, 2, 3, 4, 5],
    monthlyMode: "byDate",
    byDates: [],
    exclusions: [],
    assignmentMode: "fixed",
    defaultStart: "09:00",
    defaultEnd: "17:00",
    applyDefaultsToAll: true,
  },
  occurrences: [],
};

function toFormFromInitial(d: ParentShift): FormShift {
  return {
    serviceId: d.serviceId,
    siteId: d.siteId,
    date: d.date,
    officers: d.officers.map((o) => ({
      officerId: o.officerId,
      officerName: o.officerName,
      startTime: DEFAULT_VALUES.pattern.defaultStart,
      endTime: DEFAULT_VALUES.pattern.defaultEnd,
    })),
    pattern: d.pattern,
    occurrences: d.occurrences.map((o: any) => ({
      ...o,
      // raw overrides (may be undefined)
      enableCheckCall: o.enableCheckCall,
      enablePatrolScan: o.enablePatrolScan,
      ownerCanViewShiftLog: o.ownerCanViewShiftLog,
      // keep effective flags provided by API
      effectiveEnableCheckCall: o.effectiveEnableCheckCall,
      effectiveEnablePatrolScan: o.effectiveEnablePatrolScan,
      effectiveOwnerCanViewShiftLog: o.effectiveOwnerCanViewShiftLog,
    })),
    status: (d as any).status ?? "scheduled",
    enableCheckCall: (d as any).enableCheckCall ?? true,
    enablePatrolScan: (d as any).enablePatrolScan ?? true,
    ownerCanViewShiftLog: (d as any).ownerCanViewShiftLog ?? true,
  };
}

export default function ShiftScheduler({
  isDialogOpen,
  setIsDialogOpen,
  onSave,
  initialData,
}: Props) {
  const [step, setStep] = useState<
    "details" | "pattern" | "preview" | "review"
  >("details");
  const [calendarMonth, setCalendarMonth] = useState<Date>(
    startOfMonth(new Date())
  );
  const [editorOpenId, setEditorOpenId] = useState<string | null>(null);

  // dynamic metadata
  const [services, setServices] = useState<ServiceFE[]>([]);
  const [sites, setSites] = useState<SiteAPI[]>([]);
  const [officers, setOfficers] = useState<OfficerAPI[]>([]);
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [saving, setSaving] = useState(false);

  const form = useForm<FormShift>({
    resolver: zodResolver(shiftSchema),
    defaultValues: DEFAULT_VALUES,
    mode: "onChange",
  });
  const { control, watch, setValue, handleSubmit, getValues, trigger, reset } =
    form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "officers",
  });

  const selectedService = useMemo(() => {
    const svcId = watch("serviceId");
    return services.find((s) => s._id === svcId);
  }, [watch("serviceId"), services]);

  const selectedSite = useMemo(() => {
    const id = watch("siteId");
    return sites.find((s) => s._id === id);
  }, [watch("siteId"), sites]);

  const selectedServiceKey = selectedService?.serviceKey ?? "";

  // Site-side displayed charge for this service
  const siteServiceRow = useMemo(() => {
    return findRate(selectedSite?.serviceRates, selectedServiceKey);
  }, [selectedSite, selectedServiceKey]);

  // Load metadata when dialog opens or first time
  useEffect(() => {
    let cancelled = false;
    async function loadMeta() {
      try {
        setLoadingMeta(true);
        const { data } = await getMetaData();

        if (cancelled) return;

        const normalizedServices: ServiceFE[] = (data.services || []).map(
          (s: ServiceAPI) => ({
            _id: s._id,
            serviceName: s.serviceName,
            serviceType: normalizeServiceType(s.serviceType),
            description: s.description,
            serviceKey: s.serviceKey || keyFromName(s.serviceName),
          })
        );
        setServices(normalizedServices);
        setSites((data.sites || []) as SiteAPI[]);
        setOfficers((data.officers || []) as OfficerAPI[]);
      } catch (err) {
        console.error(err);
        toast("Failed to load metadata");
      } finally {
        if (!cancelled) setLoadingMeta(false);
      }
    }
    if (isDialogOpen || services.length === 0) loadMeta();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDialogOpen]);

  // Reset on open
  useEffect(() => {
    if (!isDialogOpen) return;
    if (initialData) {
      const fv = toFormFromInitial(initialData);
      reset(fv, { keepDirty: false, keepTouched: false });
      const d = parseISO(fv.pattern.startDate);
      setCalendarMonth(startOfMonth(d));
    } else {
      reset(DEFAULT_VALUES, { keepDirty: false, keepTouched: false });
      const d = parseISO(DEFAULT_VALUES.pattern.startDate);
      setCalendarMonth(startOfMonth(d));
    }
    setStep("details");
    setEditorOpenId(null);
  }, [isDialogOpen, initialData, reset]);

  // Clean on close
  const handleOpenChange = (open: boolean) => {
    setIsDialogOpen(open);
    if (!open) {
      reset(DEFAULT_VALUES, { keepDirty: false, keepTouched: false });
      setStep("details");
      setEditorOpenId(null);
    }
  };

  /* ---------- Generate Preview ---------- */

  const handleGenerate = async () => {
    const ok = await trigger(["serviceId", "siteId", "pattern", "officers"]);
    if (!ok) {
      setStep("details");
      return;
    }
    const pattern = getValues("pattern");
    const selectedOfficerIds = getValues("officers")
      .map((o) => o.officerId)
      .filter(Boolean);
    const baseDates = generateDates(pattern).filter(
      (iso) => !(pattern.exclusions || []).includes(iso)
    );
    const occurrences = distributeOfficers(
      baseDates,
      pattern,
      selectedOfficerIds,
      selectedService,
      officers
    );
    setValue("occurrences", occurrences, { shouldDirty: true });
    setStep("preview");
    const d = parseISO(pattern.startDate);
    setCalendarMonth(startOfMonth(d));
  };

  const occ = watch("occurrences");
  const pattern = watch("pattern");
  const conflicts = useMemo(() => conflictCheck(occ), [occ]);

  const updateEntry = (
    dateISO: string,
    officerId: string,
    partial: Partial<{ start: string; end: string }>
  ) => {
    const svcType = selectedService?.serviceType || "hourly";
    const serviceKey = selectedService?.serviceKey || "";

    const officerLookup = new Map(officers.map((o) => [o._id, o]));
    const next = occ.map((o) => {
      if (o.date !== dateISO) return o;
      const entries = o.entries.map((e) => {
        if (e.officerId !== officerId) return e;
        const start = partial.start ?? e.start;
        const end = partial.end ?? e.end;

        const off = officerLookup.get(officerId);
        const officerRateRow = findRate(off?.serviceRates, serviceKey);
        const { durationMin, durationHours, cost } = computeOfficerCostByRate(
          svcType,
          officerRateRow?.rate,
          start,
          end
        );
        return {
          ...e,
          start,
          end,
          durationMin,
          durationHours,
          dayCostOfficer: cost,
        };
      });
      return { ...o, entries };
    });
    setValue("occurrences", next, { shouldDirty: true });
  };

  const toggleOfficerOnDate = (dateISO: string, officerId: string) => {
    const idToName = Object.fromEntries(
      officers.map((o) => [o._id, o.staffName])
    );
    const idx = occ.findIndex((o) => o.date === dateISO);
    if (idx < 0) return;
    const day = occ[idx];
    const exists = day.entries.some((e) => e.officerId === officerId);
    const svcType = selectedService?.serviceType || "hourly";
    const serviceKey = selectedService?.serviceKey || "";
    const off = officers.find((o) => o._id === officerId);
    const officerRateRow = findRate(off?.serviceRates, serviceKey);

    let nextEntries = day.entries;
    if (exists) {
      nextEntries = day.entries.filter((e) => e.officerId !== officerId);
    } else {
      const start = pattern.defaultStart;
      const end = pattern.defaultEnd;
      const { durationMin, durationHours, cost } = computeOfficerCostByRate(
        svcType,
        officerRateRow?.rate,
        start,
        end
      );
      nextEntries = [
        ...day.entries,
        {
          officerId,
          officerName: idToName[officerId] ?? officerId,
          start,
          end,
          durationMin,
          durationHours,
          dayCostOfficer: cost,
        },
      ];
    }
    const next = [...occ];
    next[idx] = { ...day, entries: nextEntries };
    setValue("occurrences", next, { shouldDirty: true });
  };

  const setDayStatus = (
    dateISO: string,
    nextStatus: "not-started" | "in-progress" | "completed"
  ) => {
    const nextOcc = occ.map((o) =>
      o.date === dateISO ? { ...o, status: nextStatus } : o
    );
    setValue("occurrences", nextOcc, { shouldDirty: true });
  };

  /* ---------- Submit ---------- */

  const onSubmit = async (data: FormShift) => {
    // Aggregate officer totals
    const officerMap: Record<
      string,
      { name: string; durationMin: number; cost: number }
    > = {};
    data.occurrences.forEach((oc) => {
      oc.entries.forEach((e) => {
        if (!officerMap[e.officerId])
          officerMap[e.officerId] = {
            name: e.officerName,
            durationMin: 0,
            cost: 0,
          };
        officerMap[e.officerId].durationMin += e.durationMin;
        officerMap[e.officerId].cost += e.dayCostOfficer;
      });
    });

    const officersSummary = data.officers.map((o) => {
      const agg = officerMap[o.officerId] || {
        name: o.officerName,
        durationMin: 0,
        cost: 0,
      };
      return {
        officerId: o.officerId,
        officerName: agg.name,
        duration: Number((agg.durationMin / 60).toFixed(2)),
        cost: Number(agg.cost.toFixed(2)),
      };
    });

    // Site-side charge for selected service
    const siteChargeRow = siteServiceRow; // RateRow | undefined
    const siteChargeCurrency = siteChargeRow?.currency || "GBP";
    // Planned site charge total (per-day charge: hourly uses hours * site rate; perVisit uses site rate once per day)
    // We compute per day based on total officer duration that day (sum of entries), since site charge is per service/day
    const svcType = selectedService?.serviceType || "hourly";
    let plannedSiteCharge = 0;
    data.occurrences.forEach((o) => {
      const minutes = o.entries.reduce((a, e) => a + e.durationMin, 0);
      const hours = minutes / 60;
      const rate = Number(siteChargeRow?.rate || 0);
      const dayCharge =
        svcType === "hourly" ? hours * rate : minutes > 0 ? rate : 0;
      plannedSiteCharge += dayCharge;
    });

    const totalOfficerCost = Object.values(officerMap).reduce(
      (a, b) => a + b.cost,
      0
    );

    const payload: ParentShift = {
      ...data,
      id: crypto.randomUUID(),
      // Keep ISO dates in data; format only for display
      totalCost: Number(totalOfficerCost.toFixed(2)), // officer total cost
      serviceCost: Number(plannedSiteCharge.toFixed(2)), // site-side charge
      serviceDescription: selectedService?.serviceName || "",
      officers: officersSummary,
      // Include helpful meta so backend can store new flags
      enableCheckCall: data.enableCheckCall as any,
      enablePatrolScan: data.enablePatrolScan as any,
      ownerCanViewShiftLog: data.ownerCanViewShiftLog as any,
    };

    setSaving(true);
    try {
      await onSave(payload);
    } finally {
      setSaving(false);
    }
  };

  /* ---------- Calendar grid ---------- */

  const daysInGrid = useMemo(() => {
    const start = startOfMonth(calendarMonth);
    const end = dfEndOfMonth(calendarMonth);
    const days: Date[] = [];
    const pad = getDay(start);
    for (let i = 0; i < pad; i++) days.push(addDays(start, -(pad - i)));
    for (let d = start; !isBefore(end, d); d = addDays(d, 1)) days.push(d);
    while (days.length % 7 !== 0) days.push(addDays(days[days.length - 1], 1));
    return days;
  }, [calendarMonth]);

  /* =====================
     Render
  ===================== */

  // NEW: per-occurrence toggle setter
  type OccFlagKey =
    | "enableCheckCall"
    | "enablePatrolScan"
    | "ownerCanViewShiftLog";

  // map raw->effective field names
  const effKeyMap: Record<OccFlagKey, keyof z.infer<typeof occurrenceSchema>> =
    {
      enableCheckCall: "effectiveEnableCheckCall",
      enablePatrolScan: "effectiveEnablePatrolScan",
      ownerCanViewShiftLog: "effectiveOwnerCanViewShiftLog",
    };

  /** Given a day occurrence + root flag, return raw and effective value */
  function getOccToggle(
    occ: Partial<z.infer<typeof occurrenceSchema>> | undefined,
    key: OccFlagKey,
    rootVal: boolean
  ) {
    const raw = occ?.[key] as boolean | undefined;
    const effProvided = occ?.[effKeyMap[key]] as boolean | undefined;
    const effective =
      typeof effProvided === "boolean"
        ? effProvided
        : typeof raw === "boolean"
        ? raw
        : !!rootVal;
    return { raw, effective };
  }

  const setOccurrenceToggle = (
    dateISO: string,
    key: OccFlagKey,
    mode: ToggleMode
  ) => {
    const val = mode === "inherit" ? undefined : mode === "on";
    const next = occ.map((o) =>
      o.date === dateISO ? { ...o, [key]: val } : o
    );
    setValue("occurrences", next, { shouldDirty: true });
  };

  return (
    <Dialog open={isDialogOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <span />
      </DialogTrigger>
      <DialogContent className="w-[95vw] max-w-6xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {initialData ? "Edit Shift Schedule" : "Assign Shifts"}
          </DialogTitle>
        </DialogHeader>

        <Form key={`${initialData?.id ?? "new"}`} {...form}>
          <form
            onSubmit={handleSubmit(onSubmit, (errors) =>
              console.warn("[ShiftScheduler] validation errors:", errors)
            )}
            className="flex flex-col h-[70vh]"
          >
            <Tabs
              value={step}
              onValueChange={(v) => setStep(v as any)}
              className="flex-1 flex flex-col"
            >
              {loadingMeta ? (
                <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading site, service & officer data…
                </div>
              ) : (
                <>
                  <TabsList className="grid grid-cols-4 w-full">
                    <TabsTrigger value="details">Details</TabsTrigger>
                    <TabsTrigger value="pattern">Pattern</TabsTrigger>
                    <TabsTrigger value="preview">Preview</TabsTrigger>
                    <TabsTrigger value="review">Review</TabsTrigger>
                  </TabsList>

                  {/* DETAILS */}
                  <TabsContent value="details" className="flex-1 overflow-auto">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                      {/* Service (FIRST) */}
                      <FormField
                        control={control}
                        name="serviceId"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Service</FormLabel>
                            <Select
                              value={field.value}
                              onValueChange={field.onChange}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select a service" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {services.map((s) => (
                                  <SelectItem key={s._id} value={s._id}>
                                    {s.serviceName} ({s.serviceType})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {/* Site (SECOND) */}
                      <FormField
                        control={control}
                        name="siteId"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Site</FormLabel>
                            <Select
                              value={field.value}
                              onValueChange={field.onChange}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select Site" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {sites.map((s) => (
                                  <SelectItem key={s._id} value={s._id}>
                                    {s.siteName}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      {/* Officers */}
                      <Card className="md:col-span-2 p-4">
                        <div className="flex justify-between items-center mb-3">
                          <FormLabel>Officers</FormLabel>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              append({
                                officerId: "",
                                officerName: "",
                                startTime: "09:00",
                                endTime: "17:00",
                              })
                            }
                          >
                            <Plus className="h-4 w-4 mr-2" /> Add Officer
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                          {fields.map((f, index) => (
                            <Card key={f.id} className="p-3">
                              <div className="flex items-center justify-between mb-2">
                                <div className="text-sm font-medium">
                                  Officer {index + 1}
                                </div>
                                {fields.length > 1 && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => remove(index)}
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>

                              <FormField
                                control={control}
                                name={`officers.${index}.officerId`}
                                render={({ field }) => {
                                  const picked = new Set(
                                    getValues("officers")
                                      .map((o, i) =>
                                        i === index ? null : o.officerId
                                      )
                                      .filter(Boolean) as string[]
                                  );
                                  const options = officers.filter(
                                    (o) => !picked.has(o._id)
                                  );

                                  // 👇 per-officer rate display (for selected service)
                                  const svcKey =
                                    selectedService?.serviceKey || "";
                                  const svcType =
                                    selectedService?.serviceType || "hourly";
                                  const selectedOfficer = officers.find(
                                    (o) => o._id === field.value
                                  );
                                  const rateRow = findRate(
                                    selectedOfficer?.serviceRates,
                                    svcKey
                                  );

                                  return (
                                    <FormItem>
                                      <FormLabel>Officer</FormLabel>
                                      <Select
                                        value={field.value}
                                        onValueChange={(val) => {
                                          field.onChange(val);
                                          const selected = officers.find(
                                            (o) => o._id === val
                                          );
                                          setValue(
                                            `officers.${index}.officerName`,
                                            selected?.staffName ?? "",
                                            { shouldDirty: true }
                                          );
                                        }}
                                      >
                                        <FormControl>
                                          <SelectTrigger>
                                            <SelectValue placeholder="Select officer" />
                                          </SelectTrigger>
                                        </FormControl>
                                        <SelectContent>
                                          {options.map((o) => (
                                            <SelectItem
                                              key={o._id}
                                              value={o._id}
                                            >
                                              {o.staffName}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                      <FormMessage />

                                      {/* officer service rate line */}
                                      <div className="text-xs text-muted-foreground mt-2">
                                        {rateRow ? (
                                          <>
                                            Rate: {rateRow.currency || "GBP"}{" "}
                                            {Number(rateRow.rate || 0).toFixed(
                                              2
                                            )}{" "}
                                            {rateSuffix(svcType)}
                                          </>
                                        ) : (
                                          <>No rate set for this service</>
                                        )}
                                      </div>
                                    </FormItem>
                                  );
                                }}
                              />
                            </Card>
                          ))}
                        </div>
                      </Card>

                      {/* Site & toggles panel */}
                      <Card className="md:col-span-2 p-4 space-y-3">
                        <div className="text-sm text-muted-foreground">
                          {selectedService && (
                            <>
                              <div>
                                <b>Service:</b> {selectedService.serviceName}
                              </div>
                              <div>
                                <b>Type:</b> {selectedService.serviceType}
                              </div>
                              {selectedService.description && (
                                <div>
                                  <b>Desc:</b> {selectedService.description}
                                </div>
                              )}
                            </>
                          )}
                          {selectedSite && (
                            <div className="mt-2">
                              <b>Site:</b> {selectedSite.siteName}
                              <div className="mt-1">
                                <b>Site rate for this service:</b>{" "}
                                {siteServiceRow ? (
                                  <>
                                    {siteServiceRow.currency || "GBP"}{" "}
                                    {Number(siteServiceRow.rate || 0).toFixed(
                                      2
                                    )}{" "}
                                    {rateSuffix(
                                      selectedService?.serviceType || "hourly"
                                    )}
                                  </>
                                ) : (
                                  "— (no site rate set)"
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Feature toggles */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <FormField
                            control={control}
                            name="enableCheckCall"
                            render={({ field }) => (
                              <FormItem className="flex items-center justify-between rounded border p-3">
                                <FormLabel className="mb-0">
                                  Enable Check Call
                                </FormLabel>
                                <FormControl>
                                  <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                  />
                                </FormControl>
                              </FormItem>
                            )}
                          />
                          <FormField
                            control={control}
                            name="enablePatrolScan"
                            render={({ field }) => (
                              <FormItem className="flex items-center justify-between rounded border p-3">
                                <FormLabel className="mb-0">
                                  Enable Patrol Scanning
                                </FormLabel>
                                <FormControl>
                                  <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                  />
                                </FormControl>
                              </FormItem>
                            )}
                          />
                          <FormField
                            control={control}
                            name="ownerCanViewShiftLog"
                            render={({ field }) => (
                              <FormItem className="flex items-center justify-between rounded border p-3">
                                <FormLabel className="mb-0">
                                  Site Owner Can View Log
                                </FormLabel>
                                <FormControl>
                                  <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                  />
                                </FormControl>
                              </FormItem>
                            )}
                          />
                        </div>
                      </Card>
                    </div>
                  </TabsContent>
                </>
              )}

              {/* PATTERN */}
              <TabsContent value="pattern" className="flex-1 overflow-auto">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                  <FormField
                    control={control}
                    name="pattern.frequency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Frequency</FormLabel>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="daily">Daily</SelectItem>
                            <SelectItem value="weekly">Weekly</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={control}
                      name="pattern.startDate"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Start Date</FormLabel>
                          <Popover>
                            <PopoverTrigger asChild>
                              <FormControl>
                                <Button
                                  variant="outline"
                                  className={cn(
                                    "w-full justify-start text-left font-normal",
                                    !field.value && "text-muted-foreground"
                                  )}
                                >
                                  {field.value
                                    ? fmtUK(field.value)
                                    : "Pick a date"}
                                  <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                </Button>
                              </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="p-0" align="start">
                              <Calendar
                                mode="single"
                                required // <-- prevents unselecting
                                selected={
                                  field.value ? parseISO(field.value) : today
                                }
                                onSelect={(d) =>
                                  d && field.onChange(format(d, "yyyy-MM-dd"))
                                }
                                disabled={{ before: today }} // <-- block all past dates
                                initialFocus
                                classNames={{
                                  day_selected:
                                    "bg-emerald-600 text-white hover:bg-emerald-700",
                                  day_today: "border border-emerald-500",
                                }}
                              />
                            </PopoverContent>
                          </Popover>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={control}
                      name="pattern.endDate"
                      render={({ field }) => {
                        const startISO = watch("pattern.startDate");
                        const startDate = startISO ? parseISO(startISO) : today;

                        return (
                          <FormItem>
                            <FormLabel>End Date</FormLabel>
                            <Popover>
                              <PopoverTrigger asChild>
                                <FormControl>
                                  <Button
                                    variant="outline"
                                    className={cn(
                                      "w-full justify-start text-left font-normal",
                                      !field.value && "text-muted-foreground"
                                    )}
                                  >
                                    {field.value
                                      ? fmtUK(field.value)
                                      : "Pick a date"}
                                    <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                  </Button>
                                </FormControl>
                              </PopoverTrigger>
                              <PopoverContent className="p-0" align="start">
                                <Calendar
                                  mode="single"
                                  required
                                  selected={
                                    field.value
                                      ? parseISO(field.value)
                                      : startDate
                                  }
                                  onSelect={(d) =>
                                    d && field.onChange(format(d, "yyyy-MM-dd"))
                                  }
                                  disabled={[
                                    { before: today }, // no past dates
                                    (date) => isBefore(date, startDate), // must be >= start
                                  ]}
                                  initialFocus
                                  classNames={{
                                    day_selected:
                                      "bg-emerald-600 text-white hover:bg-emerald-700",
                                    day_today: "border border-emerald-500",
                                  }}
                                />
                              </PopoverContent>
                            </Popover>
                            <FormMessage />
                          </FormItem>
                        );
                      }}
                    />
                  </div>

                  {/* Weekly */}
                  {watch("pattern.frequency") === "weekly" && (
                    <FormField
                      control={control}
                      name="pattern.weeklyByDays"
                      render={({ field }) => (
                        <FormItem className="md:col-span-2">
                          <FormLabel>Days of Week</FormLabel>
                          <div className="flex flex-wrap gap-2">
                            {[0, 1, 2, 3, 4, 5, 6].map((d) => {
                              const selected = (field.value ?? []).includes(d);
                              return (
                                <Button
                                  key={d}
                                  type="button"
                                  variant={selected ? "default" : "outline"}
                                  onClick={() => {
                                    const set = new Set(field.value ?? []);
                                    if (set.has(d)) set.delete(d);
                                    else set.add(d);
                                    field.onChange(Array.from(set).sort());
                                  }}
                                  className="h-8"
                                >
                                  {
                                    [
                                      "Sun",
                                      "Mon",
                                      "Tue",
                                      "Wed",
                                      "Thu",
                                      "Fri",
                                      "Sat",
                                    ][d]
                                  }
                                </Button>
                              );
                            })}
                          </div>
                        </FormItem>
                      )}
                    />
                  )}

                  {/* Monthly */}
                  {watch("pattern.frequency") === "monthly" && (
                    <>
                      <FormField
                        control={control}
                        name="pattern.monthlyMode"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Monthly Mode</FormLabel>
                            <Select
                              value={field.value}
                              onValueChange={field.onChange}
                            >
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue placeholder="Select" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="byDate">
                                  Specific Dates
                                </SelectItem>
                                <SelectItem value="byOrdinal">
                                  Ordinal (e.g., 1st Mon)
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </FormItem>
                        )}
                      />

                      {watch("pattern.monthlyMode") === "byDate" && (
                        <FormField
                          control={control}
                          name="pattern.byDates"
                          render={({ field }) => (
                            <FormItem className="md:col-span-2">
                              <FormLabel>Dates in Month</FormLabel>
                              <div className="flex flex-wrap gap-2">
                                {Array.from({ length: 31 }).map((_, i) => {
                                  const d = i + 1;
                                  const selected = (field.value ?? []).includes(
                                    d
                                  );
                                  return (
                                    <Button
                                      key={d}
                                      type="button"
                                      variant={selected ? "default" : "outline"}
                                      onClick={() => {
                                        const set = new Set(field.value ?? []);
                                        if (set.has(d)) set.delete(d);
                                        else set.add(d);
                                        field.onChange(
                                          Array.from(set).sort((a, b) => a - b)
                                        );
                                      }}
                                      className="h-8"
                                    >
                                      {d}
                                    </Button>
                                  );
                                })}
                              </div>
                            </FormItem>
                          )}
                        />
                      )}

                      {watch("pattern.monthlyMode") === "byOrdinal" && (
                        <div className="grid grid-cols-2 gap-4 md:col-span-2">
                          <FormField
                            control={control}
                            name="pattern.byOrdinal.ordinal"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Ordinal</FormLabel>
                                <Select
                                  value={field.value}
                                  onValueChange={field.onChange}
                                >
                                  <FormControl>
                                    <SelectTrigger>
                                      <SelectValue placeholder="Select" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    <SelectItem value="1">1st</SelectItem>
                                    <SelectItem value="2">2nd</SelectItem>
                                    <SelectItem value="3">3rd</SelectItem>
                                    <SelectItem value="4">4th</SelectItem>
                                    <SelectItem value="last">Last</SelectItem>
                                  </SelectContent>
                                </Select>
                              </FormItem>
                            )}
                          />
                          <FormField
                            control={control}
                            name="pattern.byOrdinal.weekday"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Weekday</FormLabel>
                                <Select
                                  value={String(field.value ?? "")}
                                  onValueChange={(v) =>
                                    field.onChange(Number(v))
                                  }
                                >
                                  <FormControl>
                                    <SelectTrigger>
                                      <SelectValue placeholder="Select" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                                      <SelectItem key={d} value={String(d)}>
                                        {
                                          [
                                            "Sun",
                                            "Mon",
                                            "Tue",
                                            "Wed",
                                            "Thu",
                                            "Fri",
                                            "Sat",
                                          ][d]
                                        }
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </FormItem>
                            )}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {/* Defaults & assignment */}
                  <div className="grid grid-cols-2 gap-4 md:col-span-2">
                    <FormField
                      control={control}
                      name="pattern.defaultStart"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Default Start</FormLabel>
                          <FormControl>
                            <TimePicker
                              value={field.value}
                              onChange={field.onChange}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={control}
                      name="pattern.defaultEnd"
                      render={({ field }) => (
                        <FormField
                          control={control}
                          name="pattern.defaultEnd"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Default End</FormLabel>
                              <FormControl>
                                <TimePicker
                                  value={field.value}
                                  onChange={field.onChange}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      )}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4 md:col-span-2">
                    <FormField
                      control={control}
                      name="pattern.assignmentMode"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Assignment Mode</FormLabel>
                          <Select
                            value={field.value}
                            onValueChange={field.onChange}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="fixed">
                                Fixed (all selected per day)
                              </SelectItem>
                              <SelectItem value="roundRobin">
                                Round-robin (1/day)
                              </SelectItem>
                              <SelectItem value="balanced">
                                Balanced (least assigned)
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={control}
                      name="pattern.applyDefaultsToAll"
                      render={({ field }) => (
                        <FormItem className="flex items-center gap-3">
                          <FormLabel className="mb-0">
                            Apply defaults to all days
                          </FormLabel>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* Exclusions */}
                  <FormField
                    control={control}
                    name="pattern.exclusions"
                    render={({ field }) => (
                      <FormItem className="md:col-span-2">
                        <FormLabel>
                          Exclude Dates (comma separated dd/mm/yyyy)
                        </FormLabel>
                        <FormControl>
                          <Input
                            placeholder="14/08/2025, 21/08/2025"
                            value={(field.value ?? []).join(", ")}
                            onChange={(e) => {
                              const next = e.target.value
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean)
                                .map((s) => {
                                  // if user typed dd/mm/yyyy convert to ISO yyyy-MM-dd
                                  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
                                    const d = parse(
                                      s,
                                      "dd/MM/yyyy",
                                      new Date()
                                    );
                                    return format(d, "yyyy-MM-dd");
                                  }
                                  return s; // keep as-is (already ISO)
                                });
                              field.onChange(next);
                            }}
                          />
                        </FormControl>
                      </FormItem>
                    )}
                  />
                </div>
              </TabsContent>

              {/* PREVIEW */}
              <TabsContent value="preview" className="flex-1 overflow-auto">
                <div className="flex items-center justify-between py-3">
                  <div className="text-sm text-muted-foreground">
                    Click a badge to edit times; use “Edit Officers” to
                    add/remove for a day.
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setCalendarMonth((d) => setMonth(d, d.getMonth() - 1))
                      }
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <div className="w-40 text-center font-medium">
                      {format(calendarMonth, "MMMM yyyy")}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() =>
                        setCalendarMonth((d) => setMonth(d, d.getMonth() + 1))
                      }
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                    (d) => (
                      <div
                        key={d}
                        className="text-xs text-muted-foreground text-center"
                      >
                        {d}
                      </div>
                    )
                  )}

                  {daysInGrid.map((d, i) => {
                    const iso = format(d, "yyyy-MM-dd");
                    const isCurr = isSameMonth(d, calendarMonth);
                    const dayOcc = occ.find((o) => o.date === iso);
                    const rawStatus = dayOcc?.status ?? "not-started";
                    const isPast = isBefore(parseISO(iso), today);
                    const dayStatus =
                      isPast && rawStatus !== "completed"
                        ? ("missed" as const)
                        : rawStatus;
                    const hasEntries = !!dayOcc?.entries?.length;
                    const dayConflicts = (dayOcc?.entries ?? [])
                      .filter((e) =>
                        existingShifts.some(
                          (p) =>
                            p.date === iso && p.officerName === e.officerName
                        )
                      )
                      .map((e) => e.officerName);

                    const rootCC = watch("enableCheckCall");
                    const { raw: rawCC, effective: effCC } = getOccToggle(
                      dayOcc,
                      "enableCheckCall",
                      rootCC
                    );

                    const rootPS = watch("enablePatrolScan");
                    const { raw: rawPS, effective: effPS } = getOccToggle(
                      dayOcc,
                      "enablePatrolScan",
                      rootPS
                    );

                    const rootOV = watch("ownerCanViewShiftLog");
                    const { raw: rawOV, effective: effOV } = getOccToggle(
                      dayOcc,
                      "ownerCanViewShiftLog",
                      rootOV
                    );

                    return (
                      <Card
                        key={iso + i}
                        className={cn(
                          "p-2 min-h-[110px] transition border text-white",
                          !isCurr && "opacity-40",
                          hasEntries
                            ? cn(
                                dayStatus === "not-started" &&
                                  "bg-[#161a23] border-slate-700 hover:border-slate-500",
                                dayStatus === "in-progress" &&
                                  "bg-amber-950/30 border-amber-500/60 hover:border-amber-400/70",
                                dayStatus === "completed" &&
                                  "bg-emerald-950/30 border-emerald-500/60 hover:border-emerald-400/70",
                                dayStatus === "missed" &&
                                  "bg-red-950/30 border-red-500/60 hover:border-red-400/70"
                              )
                            : "bg-[#12151c] border-slate-800 hover:border-slate-700"
                        )}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className="text-xs font-medium">
                            {getDate(d)}
                          </div>
                          <div className="flex items-center gap-1">
                            {dayConflicts.length > 0 && (
                              <Badge
                                variant="destructive"
                                className="gap-1 text-[10px]"
                              >
                                <AlertTriangle className="h-3 w-3" />{" "}
                                {dayConflicts.length}
                              </Badge>
                            )}
                            {hasEntries && (
                              // ✅ CHANGE: add "missed" (red tone)
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] capitalize border px-2 py-0.5",
                                  dayStatus === "not-started" &&
                                    "border-slate-600 bg-slate-800/60 text-slate-200",
                                  dayStatus === "in-progress" &&
                                    "border-amber-500/60 bg-amber-900/40 text-amber-200",
                                  dayStatus === "completed" &&
                                    "border-emerald-500/60 bg-emerald-900/40 text-emerald-200",
                                  dayStatus === "missed" &&
                                    "border-red-500/60 bg-red-900/40 text-red-200"
                                )}
                                onClick={() =>
                                  setDayStatus(
                                    iso,
                                    rawStatus === "not-started"
                                      ? "in-progress"
                                      : rawStatus === "in-progress"
                                      ? "completed"
                                      : "not-started"
                                  )
                                }
                                title="Click to cycle status"
                              >
                                {dayStatus.replace("-", " ")}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          {dayOcc?.entries.map((e, idx) => {
                            const editorId = `${iso}-${e.officerId}-${idx}`;
                            const isOpen = editorOpenId === editorId;
                            const editingDisabled = dayStatus !== "not-started"; // lock once started

                            return (
                              <Popover
                                key={editorId}
                                open={isOpen && !editingDisabled}
                                onOpenChange={(open) =>
                                  setEditorOpenId(open ? editorId : null)
                                }
                              >
                                <PopoverTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className={cn(
                                      "w-full justify-between h-7 px-1",
                                      editingDisabled &&
                                        "opacity-60 cursor-not-allowed"
                                    )}
                                    disabled={editingDisabled}
                                  >
                                    <span className="truncate">
                                      {e.officerName}
                                    </span>
                                    <span className="ml-2 text-xs">
                                      {e.start}-{e.end}
                                    </span>
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent
                                  className="w-64"
                                  align="start"
                                  onOpenAutoFocus={(ev) => ev.preventDefault()}
                                >
                                  <div className="text-xs font-medium mb-2">
                                    {fmtUK(iso)}
                                  </div>
                                  <div className="grid grid-cols-2 gap-1">
                                    <div>
                                      <div className="text-xs mb-1">
                                        Start (24h)
                                      </div>
                                      <Input
                                        type="time"
                                        value={e.start}
                                        onChange={(ev) =>
                                          updateEntry(iso, e.officerId, {
                                            start: ev.target.value,
                                          })
                                        }
                                      />
                                    </div>
                                    <div>
                                      <div className="text-xs mb-1">
                                        End (24h)
                                      </div>
                                      <Input
                                        type="time"
                                        value={e.end}
                                        onChange={(ev) =>
                                          updateEntry(iso, e.officerId, {
                                            end: ev.target.value,
                                          })
                                        }
                                      />
                                    </div>
                                  </div>
                                </PopoverContent>
                              </Popover>
                            );
                          })}
                        </div>

                        {dayOcc && (
                          <div className="flex items-center gap-2 mt-2">
                            {/* Edit Officers */}
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="shrink-0"
                                  title="Edit officers"
                                  disabled={dayStatus !== "not-started"}
                                >
                                  <Users className="h-4 w-4" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-64" align="start">
                                <div className="text-xs font-medium mb-2">
                                  {fmtUK(iso)}
                                </div>
                                <div className="space-y-1">
                                  {officers.map((o) => {
                                    const selected = !!dayOcc.entries.find(
                                      (e) => e.officerId === o._id
                                    );
                                    return (
                                      <Button
                                        key={o._id}
                                        type="button"
                                        variant={
                                          selected ? "default" : "outline"
                                        }
                                        size="sm"
                                        className="w-full justify-between"
                                        onClick={() =>
                                          toggleOfficerOnDate(iso, o._id)
                                        }
                                        disabled={dayStatus !== "not-started"}
                                      >
                                        {o.staffName}
                                        <Badge variant="secondary">
                                          {selected ? "Assigned" : "Add"}
                                        </Badge>
                                      </Button>
                                    );
                                  })}
                                </div>
                              </PopoverContent>
                            </Popover>

                            {/* Global Settings (toggles connect to Details) */}
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="shrink-0"
                                  title="Day settings (overrides)"
                                  disabled={dayStatus !== "not-started"} // optional: lock once started
                                >
                                  <Settings className="h-4 w-4" />
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-72" align="start">
                                <div className="text-xs font-medium mb-2">
                                  {fmtUK(iso)} — Day Settings
                                </div>

                                {/* Check Call override */}
                                <div className="mb-3">
                                  <div className="text-xs mb-1">Check Call</div>
                                  <div className="flex gap-2">
                                    <Button
                                      type="button"
                                      variant={
                                        rawCC === undefined
                                          ? "default"
                                          : "outline"
                                      }
                                      size="sm"
                                      onClick={() =>
                                        setOccurrenceToggle(
                                          iso,
                                          "enableCheckCall",
                                          "inherit"
                                        )
                                      }
                                    >
                                      Inherit
                                    </Button>
                                    <Button
                                      type="button"
                                      variant={
                                        effCC === true ? "default" : "outline"
                                      }
                                      size="sm"
                                      onClick={() =>
                                        setOccurrenceToggle(
                                          iso,
                                          "enableCheckCall",
                                          "on"
                                        )
                                      }
                                    >
                                      On
                                    </Button>
                                    <Button
                                      type="button"
                                      variant={
                                        effCC === false ? "default" : "outline"
                                      }
                                      size="sm"
                                      onClick={() =>
                                        setOccurrenceToggle(
                                          iso,
                                          "enableCheckCall",
                                          "off"
                                        )
                                      }
                                    >
                                      Off
                                    </Button>
                                  </div>
                                  <div className="text-[11px] text-muted-foreground mt-1">
                                    Current:{" "}
                                    {dayOcc?.enableCheckCall === undefined
                                      ? `Inherit (${
                                          watch("enableCheckCall")
                                            ? "On"
                                            : "Off"
                                        })`
                                      : dayOcc.enableCheckCall
                                      ? "On"
                                      : "Off"}
                                  </div>
                                </div>

                                {/* Patrol Scanning override */}
                                <div>
                                  <div>
                                    <div className="text-xs mb-1">
                                      Patrol Scanning
                                    </div>
                                    <div className="flex gap-2">
                                      <Button
                                        type="button"
                                        variant={
                                          rawPS === undefined
                                            ? "default"
                                            : "outline"
                                        }
                                        size="sm"
                                        onClick={() =>
                                          setOccurrenceToggle(
                                            iso,
                                            "enablePatrolScan",
                                            "inherit"
                                          )
                                        }
                                      >
                                        Inherit
                                      </Button>
                                      <Button
                                        type="button"
                                        variant={
                                          effPS === true ? "default" : "outline"
                                        }
                                        size="sm"
                                        onClick={() =>
                                          setOccurrenceToggle(
                                            iso,
                                            "enablePatrolScan",
                                            "on"
                                          )
                                        }
                                      >
                                        On
                                      </Button>
                                      <Button
                                        type="button"
                                        variant={
                                          effPS === false
                                            ? "default"
                                            : "outline"
                                        }
                                        size="sm"
                                        onClick={() =>
                                          setOccurrenceToggle(
                                            iso,
                                            "enablePatrolScan",
                                            "off"
                                          )
                                        }
                                      >
                                        Off
                                      </Button>
                                    </div>
                                    <div className="text-[11px] text-muted-foreground mt-1">
                                      Current:{" "}
                                      {rawPS === undefined
                                        ? `Inherit (${rootPS ? "On" : "Off"})`
                                        : effPS
                                        ? "On"
                                        : "Off"}
                                    </div>
                                  </div>
                                </div>

                                {/* Owner View Log override */}
                                <div className="mt-3">
                                  <div className="text-xs mb-1">
                                    Owner Can View Log
                                  </div>
                                  <div className="flex gap-2">
                                    <Button
                                      type="button"
                                      variant={
                                        rawOV === undefined
                                          ? "default"
                                          : "outline"
                                      }
                                      size="sm"
                                      onClick={() =>
                                        setOccurrenceToggle(
                                          iso,
                                          "ownerCanViewShiftLog",
                                          "inherit"
                                        )
                                      }
                                    >
                                      Inherit
                                    </Button>
                                    <Button
                                      type="button"
                                      variant={
                                        effOV === true ? "default" : "outline"
                                      }
                                      size="sm"
                                      onClick={() =>
                                        setOccurrenceToggle(
                                          iso,
                                          "ownerCanViewShiftLog",
                                          "on"
                                        )
                                      }
                                    >
                                      On
                                    </Button>
                                    <Button
                                      type="button"
                                      variant={
                                        effOV === false ? "default" : "outline"
                                      }
                                      size="sm"
                                      onClick={() =>
                                        setOccurrenceToggle(
                                          iso,
                                          "ownerCanViewShiftLog",
                                          "off"
                                        )
                                      }
                                    >
                                      Off
                                    </Button>
                                  </div>
                                  <div className="text-[11px] text-muted-foreground mt-1">
                                    Current:{" "}
                                    {rawOV === undefined
                                      ? `Inherit (${rootOV ? "On" : "Off"})`
                                      : effOV
                                      ? "On"
                                      : "Off"}
                                  </div>
                                </div>

                                <div className="text-[11px] text-muted-foreground pt-2">
                                  Overrides apply to this day only.
                                </div>
                              </PopoverContent>
                            </Popover>
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </TabsContent>

              {/* REVIEW */}
              <TabsContent value="review" className="flex-1 overflow-auto">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 py-4">
                  {/* Overview */}
                  <Card className="p-4">
                    <div className="text-sm font-medium mb-2">Overview</div>
                    <div className="text-sm text-muted-foreground space-y-1">
                      <div>
                        <b>Service:</b>{" "}
                        {services.find((s) => s._id === watch("serviceId"))
                          ?.serviceName || "-"}
                      </div>
                      <div>
                        <b>Site:</b>{" "}
                        {sites.find((s) => s._id === watch("siteId"))
                          ?.siteName || "-"}
                      </div>
                      <div>
                        <b>Dates:</b> {fmtUK(watch("pattern").startDate)} →{" "}
                        {fmtUK(watch("pattern").endDate)}
                      </div>
                      <div>
                        <b>Frequency:</b> {watch("pattern").frequency}
                      </div>
                      <div>
                        <b>Occurrences:</b> {occ.length}
                      </div>
                      <div className="pt-2">
                        <b>Check Call:</b>{" "}
                        {watch("enableCheckCall") ? "Enabled" : "Disabled"}
                        <br />
                        <b>Patrol Scan:</b>{" "}
                        {watch("enablePatrolScan") ? "Enabled" : "Disabled"}
                        <br />
                        <b>Owner can view log:</b>{" "}
                        {watch("ownerCanViewShiftLog") ? "Yes" : "No"}
                      </div>
                    </div>
                    {conflicts.length > 0 && (
                      <div className="mt-3 text-sm text-red-600 flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4" /> {conflicts.length}{" "}
                        conflicts detected
                      </div>
                    )}
                  </Card>

                  {/* Officer Summary with RATE + BREAKDOWN */}
                  <Card className="p-4 lg:col-span-2">
                    <div className="text-sm font-medium mb-2">
                      Officer Summary
                    </div>
                    <ScrollArea className="h-56">
                      <table className="w-full text-sm">
                        <thead className="text-muted-foreground">
                          <tr>
                            <th className="text-left py-1">Officer</th>
                            <th className="text-left py-1">Rate</th>
                            <th className="text-left py-1">
                              {selectedService?.serviceType === "hourly"
                                ? "Total Hours"
                                : "Visits"}
                            </th>
                            <th className="text-left py-1">Breakdown</th>
                            <th className="text-left py-1">Est. Cost</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const serviceType =
                              selectedService?.serviceType || "hourly";
                            const serviceKey =
                              selectedService?.serviceKey || "";

                            // Aggregate by officer (minutes, cost, visits)
                            // helper mirrors Totals logic
                            const isOccMissed = (o: (typeof occ)[number]) =>
                              isBefore(parseISO(o.date), today) &&
                              o.status !== "completed";

                            // Aggregate by officer (minutes, cost, visits) — excluding missed days
                            const map: Record<
                              string,
                              {
                                name: string;
                                min: number;
                                cost: number;
                                days: number;
                              }
                            > = {};

                            occ.forEach((o) => {
                              if (isOccMissed(o)) return; // ⬅️ ignore missed occurrence entirely

                              const minutesPerOfficer: Record<string, number> =
                                {};

                              o.entries.forEach((e) => {
                                if (!map[e.officerId]) {
                                  map[e.officerId] = {
                                    name: e.officerName,
                                    min: 0,
                                    cost: 0,
                                    days: 0,
                                  };
                                }
                                map[e.officerId].min += e.durationMin;
                                map[e.officerId].cost += e.dayCostOfficer;

                                minutesPerOfficer[e.officerId] =
                                  (minutesPerOfficer[e.officerId] || 0) +
                                  e.durationMin;
                              });

                              // count a "visit" day per officer only if they had minutes on this (non-missed) day
                              Object.entries(minutesPerOfficer).forEach(
                                ([id, mins]) => {
                                  if (mins > 0) map[id].days += 1;
                                }
                              );
                            });
                            const officerRateById: Record<
                              string,
                              { rate: number; currency: string }
                            > = Object.fromEntries(
                              officers.map((o) => {
                                const row = findRate(
                                  o.serviceRates,
                                  serviceKey
                                );
                                return [
                                  o._id,
                                  {
                                    rate: Number(row?.rate || 0),
                                    currency: row?.currency || "GBP",
                                  },
                                ];
                              })
                            );

                            const rows = Object.entries(map).map(([id, v]) => {
                              const hrs = v.min / 60;
                              const rateInfo = officerRateById[id] || {
                                rate: 0,
                                currency: "GBP",
                              };
                              const rateText = `${
                                rateInfo.currency
                              } ${rateInfo.rate.toFixed(2)} ${rateSuffix(
                                serviceType
                              )}`;
                              const breakdown =
                                serviceType === "hourly"
                                  ? `${hrs.toFixed(2)}h × ${money(
                                      rateInfo.rate
                                    )} = ${money(v.cost)}`
                                  : `${v.days} visit(s) × ${money(
                                      rateInfo.rate
                                    )} = ${money(v.cost)}`;

                              return {
                                id,
                                name: v.name,
                                hrs,
                                visits: v.days,
                                rateText,
                                breakdown,
                                cost: v.cost,
                              };
                            });

                            const total = rows.reduce((a, r) => a + r.cost, 0);

                            return (
                              <>
                                {rows.map((r) => (
                                  <tr
                                    key={r.id}
                                    className="border-b last:border-0"
                                  >
                                    <td className="py-1">{r.name}</td>
                                    <td className="py-1">{r.rateText}</td>
                                    <td className="py-1">
                                      {selectedService?.serviceType === "hourly"
                                        ? r.hrs.toFixed(2)
                                        : r.visits}
                                    </td>
                                    <td className="py-1">{r.breakdown}</td>
                                    <td className="py-1">{money(r.cost)}</td>
                                  </tr>
                                ))}
                                <tr>
                                  <td className="py-2 font-medium">Total</td>
                                  <td className="py-2" />
                                  <td className="py-2" />
                                  <td className="py-2" />
                                  <td className="py-2 font-medium">
                                    {money(total)}
                                  </td>
                                </tr>
                              </>
                            );
                          })()}
                        </tbody>
                      </table>
                    </ScrollArea>
                  </Card>

                  {/* Totals: Officer cost, Site charge, Delta, Grand Total */}
                  <Card className="p-4 lg:col-span-3">
                    <div className="text-sm font-medium mb-2">Totals</div>
                    {(() => {
                      // ✅ CHANGE: helper to detect missed
                      const isOccMissed = (o: (typeof occ)[number]) =>
                        isBefore(parseISO(o.date), today) &&
                        o.status !== "completed";

                      // Officer side
                      let plannedOfficer = 0;
                      occ.forEach((o) => {
                        if (isOccMissed(o)) return; // ⬅️ skip missed day
                        plannedOfficer += o.entries.reduce(
                          (a, e) => a + (e.dayCostOfficer || 0),
                          0
                        );
                      });

                      // Site side (based on selected site rate for service)
                      const svcType = selectedService?.serviceType || "hourly";
                      const rate = Number(siteServiceRow?.rate || 0);
                      let plannedSite = 0;
                      occ.forEach((o) => {
                        if (isOccMissed(o)) return; // ⬅️ skip missed day
                        const minutes = o.entries.reduce(
                          (a, e) => a + e.durationMin,
                          0
                        );
                        const hours = minutes / 60;
                        const dayCharge =
                          svcType === "hourly"
                            ? hours * rate
                            : minutes > 0
                            ? rate
                            : 0;
                        plannedSite += dayCharge;
                      });

                      return (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
                          <div className="p-3 rounded border bg-muted/20">
                            <div className="text-muted-foreground">
                              Planned Officer Cost
                            </div>
                            <div className="font-semibold">
                              {money(plannedOfficer)}
                            </div>
                          </div>
                          <div className="p-3 rounded border bg-muted/20">
                            <div className="text-muted-foreground">
                              Planned Site Charge (
                              {siteServiceRow?.currency || "GBP"})
                            </div>
                            <div className="font-semibold">
                              {money(plannedSite)}
                            </div>
                          </div>
                          <div className="p-3 rounded border bg-muted/20">
                            <div className="text-muted-foreground">Revenue</div>
                            <div className="font-semibold">
                              {money(plannedSite - plannedOfficer)}
                            </div>
                          </div>
                          {/* Grand Total */}
                          <div className="p-3 rounded border bg-muted/20">
                            <div className="text-muted-foreground">
                              Grand Total (Site + Officers)
                            </div>
                            <div className="font-semibold">
                              {money(plannedSite + plannedOfficer)}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </Card>

                  {/* Notes */}
                  <Card className="p-4 lg:col-span-3">
                    <div className="text-sm font-medium mb-2">Notes</div>
                    <Textarea placeholder="Optional notes for this schedule (not persisted here)" />
                  </Card>
                </div>
              </TabsContent>
            </Tabs>

            {/* Footer */}
            <div className="mt-4 flex flex-col sm:flex-row gap-2 justify-between">
              <div className="flex items-center gap-2">
                {step === "pattern" && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleGenerate}
                    disabled={saving || loadingMeta}
                  >
                    <CalendarIcon className="h-4 w-4 mr-2" /> Generate Preview
                  </Button>
                )}
                {step === "preview" && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setStep("review")}
                    disabled={saving || loadingMeta}
                  >
                    Continue to Review
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2 mb-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsDialogOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </Button>
                {step !== "details" && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setStep(
                        step === "pattern"
                          ? "details"
                          : step === "preview"
                          ? "pattern"
                          : "preview"
                      )
                    }
                    disabled={saving}
                  >
                    Back
                  </Button>
                )}
                <Button type="submit" disabled={saving || loadingMeta}>
                  {saving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving…
                    </>
                  ) : (
                    "Save Schedule"
                  )}
                </Button>
              </div>
            </div>
          </form>
        </Form>

        <div className="absolute top-4 right-12 flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={handleGenerate}
            disabled={saving || loadingMeta}
          >
            Quick Generate
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
