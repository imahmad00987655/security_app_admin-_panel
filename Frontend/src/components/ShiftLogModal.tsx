import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Calendar as CalendarIcon,
  User,
  Clock,
  PhoneCall,
  MapPin,
  ShieldCheck,
  FileWarning,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { getShiftDailyReport } from "@/services/siteOwners";

// ---------- Types that match the API response ----------
type ReportMedia = {
  url: string;
  contentType?: string;
  size?: number;
  originalName?: string;
};

type ReportIncident = {
  id: string;
  title?: string;
  notes?: string;
  location?: string;
  securityLevel?: "low" | "medium" | "high" | "critical";
  actionTaken?: string[];
  createdAt?: string | Date;
  media: ReportMedia[];
};

type ReportScan = {
  id: string;
  scannedAt?: string | Date;
  checkpointLabel?: string;
  isWithinRadius?: boolean;
  deltaMeters?: number;
  lat?: number;
  lng?: number;
};

type ReportActivity = {
  officerId: string;
  officerName: string;
  status: "not-started" | "in-progress" | "completed";
  startedAt?: string | Date;
  completedAt?: string | Date;
  checkCalls: Array<{ at?: string | Date; note?: string }>;
  patrolScans: ReportScan[];
  incidentReports: ReportIncident[];
};

type ReportPlanned = {
  officerId: string;
  officerName: string;
  start: string;
  end: string;
};

type ReportDay = {
  date: string; // "YYYY-MM-DD"
  planned: ReportPlanned[];
  activities: ReportActivity[];
  totals: { checkCalls: number; patrolScans: number; incidents: number };
};

type ReportPayload = {
  shift: {
    id: string;
    site?: {
      siteId?: string;
      siteName?: string;
      address?: string;
      city?: string;
      siteType?: string;
    };
    service?: {
      serviceId?: string;
      serviceName?: string;
      serviceType?: string;
    };
  };
  days: ReportDay[];
};

// ---------- helpers ----------
const fmtDateUK = (iso: string | Date | undefined) => {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
};

const fmtTime = (iso: string | Date | undefined) => {
  if (!iso) return "—";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
};

const statusBadgeClass = (s: ReportActivity["status"]) =>
  s === "completed"
    ? "bg-emerald-100 text-emerald-700"
    : s === "in-progress"
    ? "bg-amber-100 text-amber-700"
    : "bg-slate-100 text-slate-700";

const metricTile = (
  label: string,
  value: number | string,
  icon?: React.ReactNode
) => (
  <div className="rounded-lg border bg-muted/20 p-3 flex items-center justify-between">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="flex items-center gap-2">
      {icon}
      <div className="font-semibold text-sm">{value}</div>
    </div>
  </div>
);

// ---------- component ----------
type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  shiftId: string | null;
};

export default function ShiftLogModal({ open, onOpenChange, shiftId }: Props) {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");

  const [incidentOpen, setIncidentOpen] = useState(false);
  const [activeIncident, setActiveIncident] = useState<ReportIncident | null>(
    null
  );

  const load = async () => {
    if (!shiftId) return;
    try {
      setLoading(true);
      const { data } = await getShiftDailyReport(shiftId, {
        from: from || undefined,
        to: to || undefined,
      });
      setReport(data);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load shift report");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && shiftId) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shiftId]);

  const hasDays = (report?.days?.length || 0) > 0;

  const aggregate = useMemo(() => {
    if (!report?.days) return { checkCalls: 0, scans: 0, incidents: 0 };
    return report.days.reduce(
      (acc, d) => {
        acc.checkCalls += d.totals?.checkCalls || 0;
        acc.scans += d.totals?.patrolScans || 0;
        acc.incidents += d.totals?.incidents || 0;
        return acc;
      },
      { checkCalls: 0, scans: 0, incidents: 0 }
    );
  }, [report]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-5xl p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle className="text-xl">Shift Activity Report</DialogTitle>
          <div className="text-sm text-muted-foreground mt-1">
            {report?.shift?.service?.serviceName ? (
              <>
                <span className="font-medium">
                  {report.shift.service.serviceName}
                </span>
                {" at "}
                <span className="font-medium">
                  {report.shift.site?.siteName || "—"}
                </span>
              </>
            ) : (
              <span className="font-medium">
                {report?.shift?.site?.siteName || "—"}
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-5 gap-2">
            {/* Filters */}
            <div className="sm:col-span-3 grid grid-cols-2 gap-2">
              <div className="relative">
                <CalendarIcon className="h-4 w-4 absolute left-2 top-3 text-muted-foreground" />
                <Input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="pl-8"
                  placeholder="From"
                />
              </div>
              <div className="relative">
                <CalendarIcon className="h-4 w-4 absolute left-2 top-3 text-muted-foreground" />
                <Input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="pl-8"
                  placeholder="To"
                />
              </div>
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => {
                  setFrom("");
                  setTo("");
                }}
              >
                Clear
              </Button>
              <Button
                className="w-full sm:w-auto"
                onClick={load}
                disabled={loading || !shiftId}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Loading
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Refresh
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Top metrics */}
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
            {metricTile(
              "Total Check Calls",
              aggregate.checkCalls,
              <PhoneCall className="h-4 w-4 text-muted-foreground" />
            )}
            {metricTile(
              "Patrol Scans",
              aggregate.scans,
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            )}
            {metricTile(
              "Incidents",
              aggregate.incidents,
              <FileWarning className="h-4 w-4 text-muted-foreground" />
            )}
          </div>
        </DialogHeader>

        <Separator className="my-4" />

        <ScrollArea className="px-6 pb-6 h-[62vh]">
          {loading && (
            <div className="flex items-center justify-center py-16 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading report…
            </div>
          )}

          {!loading && !hasDays && (
            <div className="text-sm text-muted-foreground py-16 text-center">
              No activity found for this shift
              {from || to ? " in selected range" : ""}.
            </div>
          )}

          {!loading && hasDays && (
            <div className="space-y-6">
              {report!.days.map((day) => (
                <Card key={day.date} className="p-4">
                  {/* Day header */}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CalendarIcon className="h-4 w-4 text-primary" />
                      <div className="text-sm font-semibold">
                        {fmtDateUK(day.date)}
                      </div>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <Badge variant="secondary" className="text-xs">
                        <PhoneCall className="h-3 w-3 mr-1" />{" "}
                        {day.totals.checkCalls} check call
                        {day.totals.checkCalls === 1 ? "" : "s"}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        <ShieldCheck className="h-3 w-3 mr-1" />{" "}
                        {day.totals.patrolScans} scan
                        {day.totals.patrolScans === 1 ? "" : "s"}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        <FileWarning className="h-3 w-3 mr-1" />{" "}
                        {day.totals.incidents} incident
                        {day.totals.incidents === 1 ? "" : "s"}
                      </Badge>
                    </div>
                  </div>

                  {/* Planned vs Actual */}
                  <div className="mt-3 grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {/* Planned */}
                    <div className="lg:col-span-1">
                      <div className="text-xs text-muted-foreground mb-2">
                        Planned
                      </div>
                      <div className="space-y-2">
                        {day.planned.length === 0 && (
                          <div className="text-xs text-muted-foreground">
                            No planned entries
                          </div>
                        )}
                        {day.planned.map((p, idx) => (
                          <div
                            key={`${p.officerId}-${idx}`}
                            className="rounded border bg-muted/20 px-3 py-2 flex items-center justify-between"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <User className="h-4 w-4 text-muted-foreground" />
                              <div className="truncate text-sm">
                                {p.officerName || "—"}
                              </div>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {p.start}–{p.end}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Actual (per officer) */}
                    <div className="lg:col-span-2">
                      <div className="text-xs text-muted-foreground mb-2">
                        Actual
                      </div>

                      {day.activities.length === 0 && (
                        <div className="rounded border bg-muted/10 p-4 text-xs text-muted-foreground">
                          No activity logs yet.
                        </div>
                      )}

                      <div className="space-y-3">
                        {day.activities.map((a, idx) => (
                          <div
                            key={`${a.officerId}-${idx}`}
                            className="rounded border p-3 bg-background"
                          >
                            {/* Officer + status + book in/out */}
                            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <User className="h-4 w-4 text-muted-foreground" />
                                <div className="font-medium truncate">
                                  {a.officerName || "—"}
                                </div>
                                <span
                                  className={`ml-2 px-2 py-0.5 rounded text-[11px] ${statusBadgeClass(
                                    a.status
                                  )}`}
                                >
                                  {a.status.replace("-", " ")}
                                </span>
                              </div>
                              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                <div className="flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  <span>Book-in:</span>
                                  <span className="font-medium text-foreground">
                                    {fmtTime(a.startedAt)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  <span>Book-off:</span>
                                  <span className="font-medium text-foreground">
                                    {fmtTime(a.completedAt)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <Separator className="my-3" />

                            {/* Three columns: Check calls, Scans, Incidents */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                              {/* Check calls */}
                              <div className="rounded bg-muted/20 p-3">
                                <div className="text-xs font-medium mb-2 flex items-center gap-1">
                                  <PhoneCall className="h-3 w-3" /> Check Calls
                                  ({a.checkCalls.length})
                                </div>
                                <div className="space-y-2">
                                  {a.checkCalls.length === 0 && (
                                    <div className="text-xs text-muted-foreground">
                                      No check calls
                                    </div>
                                  )}
                                  {a.checkCalls.map((c, i) => (
                                    <div key={i} className="text-xs">
                                      <span className="font-medium">
                                        {fmtTime(c.at)}
                                      </span>
                                      {c.note ? (
                                        <span className="text-muted-foreground">
                                          {" "}
                                          — {c.note}
                                        </span>
                                      ) : null}
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Patrol scans */}
                              <div className="rounded bg-muted/20 p-3">
                                <div className="text-xs font-medium mb-2 flex items-center gap-1">
                                  <ShieldCheck className="h-3 w-3" /> Patrol
                                  Scans ({a.patrolScans.length})
                                </div>
                                <div className="space-y-2">
                                  {a.patrolScans.length === 0 && (
                                    <div className="text-xs text-muted-foreground">
                                      No scans
                                    </div>
                                  )}
                                  {a.patrolScans.map((p) => (
                                    <div
                                      key={p.id}
                                      className="text-xs space-y-1 rounded border p-2 bg-background"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="font-medium">
                                          {fmtTime(p.scannedAt)}
                                        </div>
                                        {typeof p.isWithinRadius ===
                                          "boolean" && (
                                          <Badge
                                            variant="secondary"
                                            className="text-[10px]"
                                          >
                                            {p.isWithinRadius
                                              ? "Within radius"
                                              : "Out of radius"}
                                          </Badge>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1 text-muted-foreground">
                                        <MapPin className="h-3 w-3" />
                                        <span>
                                          {p.checkpointLabel || "Checkpoint"}
                                        </span>
                                      </div>
                                      {(p.deltaMeters || p.lat || p.lng) && (
                                        <div className="text-[11px] text-muted-foreground">
                                          {typeof p.deltaMeters ===
                                            "number" && (
                                            <span>
                                              Δ {p.deltaMeters.toFixed(0)}m
                                            </span>
                                          )}
                                          {(p.lat || p.lng) && (
                                            <span>
                                              {" "}
                                              · {p.lat?.toFixed(5)},
                                              {p.lng?.toFixed(5)}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Incident reports */}
                              <div className="rounded bg-muted/20 p-3">
                                <div className="text-xs font-medium mb-2 flex items-center gap-1">
                                  <FileWarning className="h-3 w-3" /> Incident
                                  Reports ({a.incidentReports.length})
                                </div>
                                <div className="space-y-2">
                                  {a.incidentReports.length === 0 && (
                                    <div className="text-xs text-muted-foreground">
                                      No incidents
                                    </div>
                                  )}
                                  {a.incidentReports.map((ir) => {
                                    const level = (
                                      ir.securityLevel || "low"
                                    ).toLowerCase() as
                                      | "low"
                                      | "medium"
                                      | "high"
                                      | "critical";
                                    const levelClass =
                                      {
                                        low: "bg-emerald-100 text-emerald-700",
                                        medium: "bg-amber-100 text-amber-700",
                                        high: "bg-orange-100 text-orange-700",
                                        critical: "bg-red-100 text-red-700",
                                      }[level] || "bg-slate-100 text-slate-700";

                                    return (
                                      <div
                                        key={ir.id}
                                        className="text-xs space-y-2 rounded border p-3 bg-background"
                                      >
                                        {/* Header: title + time/date + severity */}
                                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <FileWarning className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                                            <div className="font-medium truncate">
                                              {ir.title || "Incident"}
                                            </div>
                                            <span
                                              className={`ml-2 px-2 py-0.5 rounded ${levelClass} text-[10px]`}
                                            >
                                              {level.toUpperCase()}
                                            </span>
                                          </div>
                                        </div>

                                        {/* One-line preview to keep card compact */}
                                        {ir.notes && (
                                          <div className="text-[12px] text-muted-foreground line-clamp-2">
                                            {ir.notes}
                                          </div>
                                        )}

                                        {/* Eye icon button moved to bottom */}
                                        <div className="flex justify-between">
                                          <div className="text-[11px] text-muted-foreground">
                                            {fmtTime(ir.createdAt)} ·{" "}
                                            {fmtDateUK(ir.createdAt as any)}
                                          </div>
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className="h-6 w-6"
                                            onClick={() => {
                                              setActiveIncident(ir);
                                              setIncidentOpen(true);
                                            }}
                                          >
                                            <svg
                                              xmlns="http://www.w3.org/2000/svg"
                                              fill="none"
                                              viewBox="0 0 26 26"
                                              strokeWidth={2}
                                              stroke="currentColor"
                                              className="h-4 w-4 text-muted-foreground hover:text-primary transition"
                                            >
                                              <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                d="M2.458 12C3.732 7.943 7.523 5 12 5c4.477 0 8.268 2.943 9.542 7-1.274 4.057-5.065 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                                              />
                                              <circle cx="12" cy="12" r="3" />
                                            </svg>
                                          </Button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </ScrollArea>

        {/* Mini dialog for incident full details */}
        <Dialog
          open={incidentOpen}
          onOpenChange={(v) => {
            setIncidentOpen(v);
            if (!v) setActiveIncident(null);
          }}
        >
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileWarning className="h-4 w-4 text-primary" />
                {activeIncident?.title || "Incident Details"}
              </DialogTitle>
            </DialogHeader>

            {activeIncident ? (
              <div className="space-y-3 text-sm">
                {/* Meta row */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">
                    {fmtTime(activeIncident.createdAt)} ·{" "}
                    {fmtDateUK(activeIncident.createdAt as any)}
                  </span>
                  {activeIncident.securityLevel && (
                    <Badge
                      variant="secondary"
                      className={
                        {
                          low: "bg-emerald-100 text-emerald-700",
                          medium: "bg-amber-100 text-amber-700",
                          high: "bg-orange-100 text-orange-700",
                          critical: "bg-red-100 text-red-700",
                        }[activeIncident.securityLevel] ||
                        "bg-slate-100 text-slate-700"
                      }
                    >
                      {activeIncident.securityLevel.toUpperCase()}
                    </Badge>
                  )}
                </div>

                {/* Location */}
                {activeIncident.location && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span>{activeIncident.location}</span>
                  </div>
                )}

                {/* Notes */}
                {activeIncident.notes && (
                  <div>
                    <div className="text-xs font-medium text-muted-foreground mb-1">
                      Notes
                    </div>
                    <div className="whitespace-pre-wrap leading-6">
                      {activeIncident.notes}
                    </div>
                  </div>
                )}

                {/* Action taken */}
                {activeIncident.actionTaken &&
                  activeIncident.actionTaken.length > 0 && (
                    <div>
                      <div className="text-xs font-medium text-muted-foreground mb-1">
                        Action Taken
                      </div>
                      <ul className="list-disc pl-5 space-y-1">
                        {activeIncident.actionTaken.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                {/* Media */}
                <div>
                  <div className="text-xs font-medium text-muted-foreground mb-2">
                    Media
                  </div>
                  {activeIncident.media?.length ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeIncident.media.map((m, i) => (
                        <a
                          key={`${activeIncident.id}-${i}`}
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                          className="group rounded border p-2 hover:bg-muted/40 flex items-center gap-2"
                        >
                          <ImageIcon className="h-4 w-4 text-muted-foreground group-hover:text-foreground" />
                          <div className="truncate text-xs">
                            {m.originalName || m.contentType || "media"}
                          </div>
                        </a>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      No media
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
