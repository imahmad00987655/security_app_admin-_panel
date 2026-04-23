// pages/Shifts.tsx  — UPDATED

import * as React from "react";
import { useMemo, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Eye } from "lucide-react";
import ShiftLogModal from "@/components/ShiftLogModal";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
} from "@/components/ui/alert-dialog";

import {
  Search,
  Calendar as CalendarIcon,
  User,
  Briefcase,
  Edit,
  Trash2,
} from "lucide-react";
import ShiftScheduler from "@/pages/shiftscheduler";
import { toast } from "@/components/ui/sonner";

import {
  getShifts,
  createShift,
  updateShift,
  deleteShift,
  getShiftById,
} from "@/services/shifts";

/* ========= Types (match ShiftScheduler payload & API) ========= */

type OfficerSummary = {
  officerId: string;
  officerName: string;
  duration: number; // hours (decimal)
  cost: number; // currency
};

type OccurrenceEntry = {
  officerId: string;
  officerName: string;
  start: string; // "HH:mm"
  end: string; // "HH:mm"
  durationMin: number;
  durationHours: number;
  dayCostOfficer: number; // <-- aligned with scheduler; legacy fallback handled in mappers
};

type Occurrence = {
  date: string; // yyyy-MM-dd
  entries: OccurrenceEntry[];
  status?: "not-started" | "in-progress" | "completed";
};

type Pattern = {
  frequency: "daily" | "weekly" | "monthly";
  startDate: string; // yyyy-MM-dd
  endDate: string; // yyyy-MM-dd
  weeklyByDays?: number[];
  monthlyMode?: "byDate" | "byOrdinal";
  byDates?: number[];
  byOrdinal?: { ordinal: "1" | "2" | "3" | "4" | "last"; weekday: number };
  exclusions?: string[];
  assignmentMode: "fixed" | "roundRobin" | "balanced";
  defaultStart: string; // HH:mm
  defaultEnd: string; // HH:mm
  applyDefaultsToAll: boolean;
};

export type Shift = {
  id: string;
  siteId: string;
  siteName?: string;
  serviceId: string;
  serviceName?: string;
  date: string; // yyyy-MM-dd
  serviceCost: number; // site-side charge total
  serviceDescription: string; // service description
  officers: OfficerSummary[];
  pattern: Pattern;
  occurrences: Occurrence[];
  totalCost: number; // officer-side total
  clientId?: string;
  status?: "scheduled" | "in-progress" | "completed";

  // NEW feature flags from scheduler
  enableCheckCall?: boolean;
  enablePatrolScan?: boolean;
  ownerCanViewShiftLog?: boolean;
};

/* ---------- helpers ---------- */
function formatUK(isoYmd: string) {
  if (!isoYmd) return "";
  // Show dd-MM-yyyy per requirement
  const [y, m, d] = isoYmd.split("-");
  if (!y || !m || !d) return isoYmd;
  return `${d}-${m}-${y}`;
}

/* ---------- mapping helpers ---------- */

// Map a single shift returned from GET /api/shifts (list shape)
function mapShiftFromListApi(raw: any): Shift {
  return {
    id: String(raw._id ?? raw.id),
    clientId: raw.clientId,
    siteId: raw.site?.siteId || raw.siteId || String(raw.site?._id ?? ""),
    siteName: raw.site?.siteName || raw.siteName || "",
    serviceId:
      raw.service?.serviceId || raw.serviceId || String(raw.service?._id ?? ""),
    serviceName: raw.service?.serviceName || raw.serviceName || "",
    date: (raw.date || "").slice(0, 10),

    // officers summary from API if included
    officers: Array.isArray(raw.officers)
      ? raw.officers.map((o: any) => ({
          officerId: String(
            o.officerId ??
              (typeof o.officer === "string" ? o.officer : o.officer?._id) ??
              ""
          ),
          officerName: o.officerName ?? o.officer?.staffName ?? "",
          duration: Number(o.duration ?? 0),
          cost: Number(o.cost ?? 0),
        }))
      : [],

    // pattern (ensure ISO yyyy-mm-dd)
    pattern: {
      ...(raw.pattern || {}),
      startDate: raw?.pattern?.startDate?.slice(0, 10),
      endDate: raw?.pattern?.endDate?.slice(0, 10),
      exclusions: (raw?.pattern?.exclusions || []).map((d: string) =>
        d?.slice(0, 10)
      ),
    },

    // occurrences (detail may omit in list; keep empty safe)
    occurrences: Array.isArray(raw.occurrences)
      ? raw.occurrences.map((oc: any) => ({
          date: (oc.date ?? "").slice(0, 10),
          status: oc.status || "not-started",
          entries: Array.isArray(oc.entries)
            ? oc.entries.map((e: any) => ({
                officerId: String(
                  e.officerId ??
                    (typeof e.officer === "string"
                      ? e.officer
                      : e.officer?._id) ??
                    ""
                ),
                officerName: e.officerName ?? e.officer?.staffName ?? "",
                start: e.start,
                end: e.end,
                durationMin: Number(e.durationMin ?? 0),
                durationHours: Number(e.durationHours ?? 0),
                dayCostOfficer: Number(
                  // prefer new field, fallback to legacy dayCost
                  typeof e.dayCostOfficer !== "undefined"
                    ? e.dayCostOfficer
                    : e.dayCost ?? 0
                ),
              }))
            : [],
        }))
      : [],

    totalCost: Number(raw.totalCost ?? 0), // officer total
    serviceCost: Number(raw.serviceCost ?? 0), // site charge total
    serviceDescription:
      raw.serviceDescription ?? raw.service?.description ?? "",
    status: raw.status || "scheduled",

    enableCheckCall:
      typeof raw.enableCheckCall === "boolean" ? raw.enableCheckCall : true,
    enablePatrolScan:
      typeof raw.enablePatrolScan === "boolean" ? raw.enablePatrolScan : true,
    ownerCanViewShiftLog:
      typeof raw.ownerCanViewShiftLog === "boolean"
        ? raw.ownerCanViewShiftLog
        : true,
  };
}

// Map a single shift from GET /api/shifts/:id (usually populated Mongoose doc)
function mapShiftFromDetailApi(raw: any): Shift {
  const siteId =
    typeof raw.site === "string"
      ? raw.site
      : raw.site?.siteId ?? String(raw.site?._id ?? "");
  const siteName = typeof raw.site === "object" ? raw.site?.siteName ?? "" : "";

  const serviceId =
    typeof raw.service === "string"
      ? raw.service
      : raw.service?.serviceId ?? String(raw.service?._id ?? "");
  const serviceName =
    typeof raw.service === "object" ? raw.service?.serviceName ?? "" : "";

  const officers = (raw.officers || []).map((o: any) => {
    const officerId =
      o.officerId ??
      (typeof o.officer === "string"
        ? o.officer
        : String(o.officer?._id ?? ""));
    const officerName = o.officerName ?? o.officer?.staffName ?? "";
    return {
      officerId: String(officerId ?? ""),
      officerName: officerName ?? "",
      duration: Number(o.duration ?? 0),
      cost: Number(o.cost ?? 0),
    };
  });

  const occurrences = (raw.occurrences || []).map((oc: any) => ({
    date: (oc.date ?? "").slice(0, 10),
    status: oc.status || "not-started",
    entries: (oc.entries || []).map((e: any) => {
      const officerId =
        e.officerId ??
        (typeof e.officer === "string"
          ? e.officer
          : String(e.officer?._id ?? ""));
      const officerName = e.officerName ?? e.officer?.staffName ?? "";
      return {
        officerId: String(officerId ?? ""),
        officerName: officerName ?? "",
        start: e.start,
        end: e.end,
        durationMin: Number(e.durationMin ?? 0),
        durationHours: Number(e.durationHours ?? 0),
        dayCostOfficer: Number(
          typeof e.dayCostOfficer !== "undefined"
            ? e.dayCostOfficer
            : e.dayCost ?? 0
        ),
      };
    }),
  }));

  const pattern: Pattern = {
    ...(raw.pattern || {}),
    startDate: raw?.pattern?.startDate?.slice(0, 10),
    endDate: raw?.pattern?.endDate?.slice(0, 10),
    exclusions: (raw?.pattern?.exclusions || []).map((d: string) =>
      d?.slice(0, 10)
    ),
  };

  return {
    id: String(raw._id ?? raw.id),
    clientId: raw.clientId,
    siteId,
    siteName,
    serviceId,
    serviceName,
    date: (raw.date || "").slice(0, 10),
    officers,
    pattern,
    occurrences,
    totalCost: Number(raw.totalCost ?? 0),
    serviceCost: Number(raw.serviceCost ?? 0),
    serviceDescription:
      raw.serviceDescription ?? raw.service?.description ?? "",
    status: raw.status || "scheduled",

    enableCheckCall:
      typeof raw.enableCheckCall === "boolean" ? raw.enableCheckCall : true,
    enablePatrolScan:
      typeof raw.enablePatrolScan === "boolean" ? raw.enablePatrolScan : true,
    ownerCanViewShiftLog:
      typeof raw.ownerCanViewShiftLog === "boolean"
        ? raw.ownerCanViewShiftLog
        : true,
  };
}

/* ======================
   Component
====================== */

export default function Shifts() {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [isSchedulerOpen, setIsSchedulerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [schedulerInitial, setSchedulerInitial] = useState<Shift | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [logModalOpen, setLogModalOpen] = useState(false); // NEW
  const [logShiftId, setLogShiftId] = useState<string | null>(null); // NEW

  const handleViewLog = (shiftId: string) => {
    setLogShiftId(shiftId);
    setLogModalOpen(true);
  };

  // fetch list
  const load = async () => {
    try {
      setLoading(true);
      const { data } = await getShifts();
      setShifts((data || []).map(mapShiftFromListApi));
    } catch (e: any) {
      console.error(e);
      toast.error("Failed to load shifts");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // search
  const filteredShifts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return shifts;
    return shifts.filter((shift) => {
      const siteMatch = (shift.siteName || "").toLowerCase().includes(term);
      const serviceMatch = (shift.serviceName || "")
        .toLowerCase()
        .includes(term);
      const officerMatch = shift.officers?.some((o) =>
        (o.officerName || "").toLowerCase().includes(term)
      );
      return siteMatch || serviceMatch || officerMatch;
    });
  }, [searchTerm, shifts]);

  const handleOpenNew = () => {
    setSchedulerInitial(null);
    setEditingId(null);
    setIsSchedulerOpen(true);
  };

  const handleEdit = async (shift: Shift) => {
    try {
      setEditingId(shift.id);
      const { data } = await getShiftById(shift.id);
      setSchedulerInitial(mapShiftFromDetailApi(data));
      setIsSchedulerOpen(true);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load shift");
    }
  };

  const confirmAndDelete = async () => {
    if (!confirmDeleteId) return;
    try {
      setDeleting(true);
      await deleteShift(confirmDeleteId);
      toast.success("Shift deleted");
      await load();
    } catch (e) {
      console.error(e);
      toast.error("Failed to delete shift");
    } finally {
      setDeleting(false);
      setConfirmDeleteId(null);
    }
  };

  // Save (create or update)
  const handleSaveShift = async (payload: Shift) => {
    try {
      if (editingId) {
        await updateShift(editingId, payload);
        toast.success("Shift updated");
      } else {
        await createShift(payload);
        toast.success("Shift created");
      }
      await load();
      setIsSchedulerOpen(false);
      setEditingId(null);
      setSchedulerInitial(null);
    } catch (e: any) {
      if (e?.response?.status === 409 && e?.response?.data?.conflicts) {
        const conflicts = e.response.data.conflicts as Array<{
          date: string;
          officerName?: string;
          officerId?: string;
          officer?: string;
          existing: { start: string; end: string };
          incoming: { start: string; end: string };
        }>;

        const lines = conflicts
          .slice(0, 3)
          .map((c) => {
            const name = c.officerName ?? c.officer ?? c.officerId ?? "Unknown";
            return `• ${formatUK(c.date)} – ${name} overlaps ${
              c.existing.start
            }-${c.existing.end} with ${c.incoming.start}-${c.incoming.end}`;
          })
          .join("\n");

        toast.error(
          `Schedule conflicts detected:\n${lines}${
            conflicts.length > 3 ? `\n…and ${conflicts.length - 3} more` : ""
          }`
        );
      } else {
        console.error(e);
        toast.error("Failed to save shift");
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Shifts</h1>
          <p className="text-sm text-muted-foreground">
            Manage security shift schedules and officer assignments
          </p>
        </div>

        {/* Scheduler Modal */}
        <ShiftScheduler
          key={schedulerInitial?.id || "new"}
          isDialogOpen={isSchedulerOpen}
          setIsDialogOpen={(open) => {
            setIsSchedulerOpen(open);
            if (!open) {
              setEditingId(null);
              setSchedulerInitial(null);
            }
          }}
          onSave={handleSaveShift}
          initialData={schedulerInitial}
        />

        <Button onClick={handleOpenNew}>+ Add Shift Schedule</Button>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by site, service, or officer…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full sm:max-w-sm"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="text-sm text-muted-foreground">Loading…</div>
      ) : (
        <div className="grid gap-4">
          {filteredShifts.map((shift) => (
            <Card key={shift.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-primary/10 rounded-lg flex-shrink-0">
                      <CalendarIcon className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-lg truncate">
                        {shift.siteName || "—"}
                      </CardTitle>
                      <p className="text-sm text-muted-foreground truncate">
                        {formatUK(shift.date)}
                      </p>
                    </div>
                    {shift.status && (
                      <span
                        className={
                          "ml-2 px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap " +
                          (shift.status === "scheduled"
                            ? "bg-blue-50 text-blue-700"
                            : shift.status === "in-progress"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-emerald-50 text-emerald-700")
                        }
                        title="Shift status"
                      >
                        {shift.status.replace("-", " ")}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 items-end sm:items-center">
                    <div className="text-right ml-2">
                      <p className="text-lg font-bold text-primary">
                        £{Number(shift.totalCost || 0).toFixed(2)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {shift.officers.length} officer
                        {shift.officers.length > 1 ? "s" : ""} assigned
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleViewLog(shift.id)}
                        title="View Shift Log"
                      >
                        <Eye className="h-4 w-4" />
                        <span className="ml-2 hidden sm:inline">View Log</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleEdit(shift)}
                      >
                        <Edit className="h-4 w-4" />
                        <span className="ml-2 hidden sm:inline">Edit</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmDeleteId(shift.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                        <span className="ml-2 hidden sm:inline">Delete</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                    <div className="flex items-center gap-2">
                      <Briefcase className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <p className="text-muted-foreground">Service</p>
                        <p className="font-medium truncate">
                          {shift.serviceName || "—"}
                        </p>
                      </div>
                    </div>
                    <div>
                      <p className="text-muted-foreground">
                        Service Description
                      </p>
                      <p className="font-medium text-xs">
                        {shift.serviceDescription || "—"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-muted-foreground">
                        Site Charge (total)
                      </p>
                      <p className="font-medium">
                        £{Number(shift.serviceCost || 0).toFixed(2)}
                      </p>
                    </div>
                  </div>

                  {/* Feature flags quick glance */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="rounded bg-muted/30 px-3 py-2">
                      <span className="text-muted-foreground">
                        Check Call:{" "}
                      </span>
                      <span className="font-medium">
                        {shift.enableCheckCall ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                    <div className="rounded bg-muted/30 px-3 py-2">
                      <span className="text-muted-foreground">
                        Patrol Scanning:{" "}
                      </span>
                      <span className="font-medium">
                        {shift.enablePatrolScan ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                    <div className="rounded bg-muted/30 px-3 py-2">
                      <span className="text-muted-foreground">
                        Owner Can View Log:{" "}
                      </span>
                      <span className="font-medium">
                        {shift.ownerCanViewShiftLog ? "Yes" : "No"}
                      </span>
                    </div>
                  </div>

                  <div className="border-t pt-4">
                    <h4 className="font-medium mb-3">Officer Assignments</h4>
                    <div className="grid gap-3">
                      {shift.officers.map((officer, idx) => (
                        <div
                          key={`${officer.officerId}-${idx}`}
                          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 p-3 bg-muted/30 rounded-lg"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <User className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium truncate">
                              {officer.officerName}
                            </span>
                          </div>
                          <div className="flex items-center gap-4 text-sm">
                            <span className="font-medium text-primary">
                              £{Number(officer.cost || 0).toFixed(2)} (
                              {Number(officer.duration || 0).toFixed(2)}h)
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}

          {filteredShifts.length === 0 && (
            <div className="text-sm text-muted-foreground text-center py-10">
              No shifts yet. Click{" "}
              <span className="font-medium">“+ Add Shift Schedule”</span> to
              create one.
            </div>
          )}
        </div>
      )}
      <ShiftLogModal
        open={logModalOpen}
        onOpenChange={(v) => setLogModalOpen(v)}
        shiftId={logShiftId}
      />
      <AlertDialog
        open={!!confirmDeleteId}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this shift?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The schedule, assignments, and
              occurrences for this shift will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmAndDelete} disabled={deleting}>
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
