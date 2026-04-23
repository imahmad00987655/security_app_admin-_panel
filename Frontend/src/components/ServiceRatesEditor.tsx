// components/ServiceRatesEditor.tsx
import React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectItem,
  SelectContent,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, RotateCcw, Search } from "lucide-react";

type ServiceRate = {
  serviceKey: string; // unique key (e.g., "guarding")
  label: string; // display label (e.g., "Guarding")
  currency: string; // e.g., "GBP", "USD"
  rate: number; // numeric rate
};

type Props = {
  /** Current working list. Parent owns the state. */
  serviceRates: ServiceRate[];
  /** Update list in parent. */
  setServiceRates: (next: ServiceRate[]) => void;
  /** Canonical master list (we'll ensure all exist). */
  master?: ServiceRate[];
  /** Show a search box to filter services. */
  searchable?: boolean;
  /** Set a scrollable height for long lists. */
  maxHeight?: number | string;
  /** Optional list of allowed currencies. */
  currencies?: string[];
  /** Optional loading state (shows skeleton). */
  loading?: boolean;
};

const DEFAULT_CURRENCIES = ["GBP", "USD", "EUR"];

function ensureAllFromMaster(
  current: ServiceRate[],
  master: ServiceRate[] = []
) {
  const keys = new Set(current.map((s) => s.serviceKey));
  const missing = master
    .filter((m) => !keys.has(m.serviceKey))
    .map((m) => ({ ...m, rate: Number(m.rate ?? 0) || 0 }));
  return [...current, ...missing];
}

function sortByLabel(a: ServiceRate, b: ServiceRate) {
  return a.label.localeCompare(b.label, undefined, { sensitivity: "base" });
}

export default function ServiceRatesEditor({
  serviceRates,
  setServiceRates,
  master = [],
  searchable = true,
  maxHeight = 280,
  currencies = DEFAULT_CURRENCIES,
  loading = false,
}: Props) {
  const [query, setQuery] = React.useState("");
  const [addOpen, setAddOpen] = React.useState(false);
  const [newLabel, setNewLabel] = React.useState("");
  const [newKey, setNewKey] = React.useState("");
  const [newCurrency, setNewCurrency] = React.useState(currencies[0] || "GBP");

  const filtered = React.useMemo(() => {
    const list = (serviceRates || []).slice().sort(sortByLabel);
    if (!query.trim()) return list;
    const q = query.trim().toLowerCase();
    return list.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.serviceKey.toLowerCase().includes(q) ||
        s.currency.toLowerCase().includes(q)
    );
  }, [serviceRates, query]);

  const updateRate = (key: string, val: string) => {
    const num = Number(val);
    setServiceRates(
      serviceRates.map((s) =>
        s.serviceKey === key
          ? { ...s, rate: Number.isFinite(num) ? num : 0 }
          : s
      )
    );
  };

  const updateCurrency = (key: string, currency: string) => {
    setServiceRates(
      serviceRates.map((s) => (s.serviceKey === key ? { ...s, currency } : s))
    );
  };

  const addCustomService = () => {
    const key =
      newKey.trim() || newLabel.trim().toLowerCase().replace(/\s+/g, "-");
    const label = newLabel.trim();
    if (!key || !label) return;

    // Prevent duplicates by key
    if (serviceRates.some((s) => s.serviceKey === key)) {
      // If duplicate, just close dialog silently; parent can toast if needed
      setAddOpen(false);
      return;
    }

    const next = [
      ...serviceRates,
      { serviceKey: key, label, currency: newCurrency, rate: 0 },
    ];

    setServiceRates(next.sort(sortByLabel));
    setNewLabel("");
    setNewKey("");
    setNewCurrency(currencies[0] || "GBP");
    setAddOpen(false);
  };

  const resetAllToZero = () => {
    setServiceRates(serviceRates.map((s) => ({ ...s, rate: 0 })));
  };

  return (
    <Card>
      <CardContent className="pt-4 space-y-4">
        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            {searchable && (
              <div className="relative">
                <Search className="h-4 w-4 absolute left-2 top-2.5 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search services…"
                  className="pl-8 w-64"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={resetAllToZero}
              title="Reset all rates to 0"
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Reset All
            </Button>
          </div>
        </div>

        {/* List (scrollable) */}
        <div
          className="bl-scroll pr-1"
          style={{
            maxHeight:
              typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight,
            overflowY: "auto",
          }}
        >
          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center animate-pulse"
                >
                  <div className="sm:col-span-5 h-5 bg-muted rounded" />
                  <div className="sm:col-span-3 h-9 bg-muted rounded" />
                  <div className="sm:col-span-4 h-9 bg-muted rounded" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-sm text-muted-foreground py-6">
              No services found. Try a different search.
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((s) => (
                <div
                  key={s.serviceKey}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                >
                  {/* Label + key */}
                  <div className="sm:col-span-5">
                    <div className="font-medium leading-tight">{s.label}</div>
                    <div className="text-xs text-muted-foreground break-all">
                      {s.serviceKey}
                    </div>
                  </div>

                  {/* Currency */}
                  <div className="sm:col-span-3">
                    <Select
                      value={s.currency}
                      onValueChange={(val) => updateCurrency(s.serviceKey, val)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Currency" />
                      </SelectTrigger>
                      <SelectContent>
                        {currencies.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Rate */}
                  <div className="sm:col-span-4">
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={0}
                      value={Number.isFinite(s.rate) ? s.rate : 0}
                      onChange={(e) => updateRate(s.serviceKey, e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="text-xs text-muted-foreground">
          Unfilled or invalid rates save as <strong>0</strong> by default. Use
          “Add Missing” to include any new master services automatically.
        </div>
      </CardContent>
    </Card>
  );
}
