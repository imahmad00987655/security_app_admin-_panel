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
import { Textarea } from "@/components/ui/textarea";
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
import {
  Plus,
  Edit,
  Trash2,
  Search,
  UserCheck,
  Badge as BadgeIcon,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  getOfficers,
  createOfficer,
  updateOfficer,
  deleteOfficer,
} from "@/services/officers";
import { getServices as fetchServicesApi } from "@/services/services";
import ServiceRatesEditor from "@/components/ServiceRatesEditor";

// ---------------- Schema & Types ----------------
const officerSchema = z.object({
  staffName: z.string().min(2, "Staff name must be at least 2 characters"),
  employeeCode: z.string().min(2, "Employee code is required"),
  phoneNumber: z.string().min(10, "Phone number must be at least 10 digits"),
  email: z.string().email("Invalid email address"),
  // Optional on edit; if provided, must be >= 8
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional(),
  address: z.string().min(5, "Address must be at least 5 characters"),
  siaLicenseNumber: z
    .string()
    .min(5, "SIA licence number must be at least 5 characters"),
  licenseExpiryDate: z.string().min(1, "Licence expiry date is required"),
  visaType: z.string().min(1, "Visa type is required"),
  visaExpiryDate: z.string().min(1, "Visa expiry date is required"),
  status: z.enum(["active", "blocked"]).default("active"),
  // We'll ignore serviceRates here; we manage it separately in state and send in payload
});

type OfficerForm = z.infer<typeof officerSchema>;
type Officer = OfficerForm & {
  id: string;
  serviceRates?: Array<{
    serviceKey: string;
    label: string;
    currency: string;
    rate: number;
  }>;
};

// ---------------- Helpers ----------------
const formatDate = (dateString: string) => {
  if (!dateString) return "N/A";
  const d = new Date(dateString);
  return isNaN(d.getTime())
    ? "N/A"
    : d.toLocaleDateString("en-GB", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
};
const formatDateForInput = (date: string | Date) =>
  new Date(date).toISOString().split("T")[0];

const VISA_TYPES = [
  "UK Citizen",
  "Work Visa",
  "Student Visa",
  "Permanent Resident",
  "EU Citizen",
  "Spouse Visa",
  "Other",
];

type RateItem = {
  serviceKey: string;
  label: string;
  currency: string;
  rate: number;
};

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");

function mergeRates(master: RateItem[], existing?: RateItem[]) {
  const byKey = new Map((existing || []).map((r) => [r.serviceKey, r]));
  return master.map((m) => {
    const hit = byKey.get(m.serviceKey);
    return hit ? { ...m, rate: Number(hit.rate || 0) } : { ...m, rate: 0 };
  });
}

// ---------------- Component ----------------
const Officers: React.FC = () => {
  const isMobile = useIsMobile();

  const [officers, setOfficers] = useState<Officer[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingOfficer, setEditingOfficer] = useState<Officer | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Dynamic services
  const [masterServices, setMasterServices] = useState<RateItem[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);

  // Editor state for officer-specific rates
  const [serviceRates, setServiceRates] = useState<RateItem[]>([]);

  const form = useForm<OfficerForm>({
    resolver: zodResolver(officerSchema),
    defaultValues: {
      staffName: "",
      employeeCode: "",
      phoneNumber: "",
      email: "",
      password: undefined,
      address: "",
      siaLicenseNumber: "",
      licenseExpiryDate: "",
      visaType: "",
      visaExpiryDate: "",
      status: "active",
    },
  });

  const loadOfficers = async () => {
    setLoading(true);
    try {
      const res = await getOfficers();
      const list = Array.isArray(res?.data) ? res.data : res?.data?.data || [];
      const normalized: Officer[] = list.map((o: any) => ({
        id: o._id,
        staffName: o.staffName,
        employeeCode: o.employeeCode,
        phoneNumber: o.phoneNumber,
        email: o.email,
        address: o.address,
        siaLicenseNumber: o.siaLicenseNumber,
        licenseExpiryDate: o.licenseExpiryDate,
        visaType: o.visaType,
        visaExpiryDate: o.visaExpiryDate,
        status: o.status || "active",
        serviceRates: o.serviceRates || [], // <- bring from backend if present
      }));
      setOfficers(normalized);
    } catch (error) {
      toast("Failed to fetch officers");
    } finally {
      setLoading(false);
    }
  };

  const loadServices = async () => {
    setServicesLoading(true);
    try {
      const res = await fetchServicesApi();
      const list = Array.isArray(res?.data) ? res.data : res?.data?.data || [];
      const master: RateItem[] = list.map((svc: any) => ({
        serviceKey: slugify(svc.serviceName),
        label: svc.serviceName,
        currency: "GBP",
        rate: 0,
      }));
      setMasterServices(master);

      // If dialog is open, ensure editor rates reflect master
      setServiceRates((prev) =>
        prev.length ? mergeRates(master, prev) : master.map((m) => ({ ...m }))
      );
    } catch (e) {
      toast("Failed to load services");
    } finally {
      setServicesLoading(false);
    }
  };

  useEffect(() => {
    loadOfficers();
    loadServices();
  }, []);

  // Keep editor merged if master changes
  useEffect(() => {
    if (!masterServices.length) return;
    setServiceRates((prev) => mergeRates(masterServices, prev));
  }, [masterServices]);

  const filteredOfficers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return officers;
    return officers.filter(
      (o) =>
        o.staffName.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.siaLicenseNumber.toLowerCase().includes(q)
    );
  }, [officers, searchTerm]);

  const onSubmit = async (data: OfficerForm) => {
    try {
      // Build payload; convert date strings to Date; omit password if empty on edit
      const payload: any = {
        staffName: data.staffName,
        employeeCode: data.employeeCode,
        phoneNumber: data.phoneNumber,
        email: data.email,
        address: data.address,
        siaLicenseNumber: data.siaLicenseNumber,
        licenseExpiryDate: new Date(data.licenseExpiryDate),
        visaType: data.visaType,
        visaExpiryDate: new Date(data.visaExpiryDate),
        status: data.status,
        serviceRates: serviceRates.map((s) => ({
          serviceKey: s.serviceKey,
          label: s.label,
          currency: s.currency,
          rate: Number(s.rate || 0),
        })),
      };
      if (data.password && data.password.length >= 8) {
        payload.password = data.password;
      } else if (!editingOfficer) {
        toast("Password is required for new officers");
        return;
      }

      if (editingOfficer) {
        const res = await updateOfficer(editingOfficer.id, payload);
        const updated = res?.data?.officer || res?.data;
        const normalized: Officer = {
          id: updated._id,
          staffName: updated.staffName,
          employeeCode: updated.employeeCode,
          phoneNumber: updated.phoneNumber,
          email: updated.email,
          address: updated.address,
          siaLicenseNumber: updated.siaLicenseNumber,
          licenseExpiryDate: updated.licenseExpiryDate,
          visaType: updated.visaType,
          visaExpiryDate: updated.visaExpiryDate,
          status: updated.status || "active",
          serviceRates: updated.serviceRates || [],
        };
        setOfficers((prev) =>
          prev.map((o) => (o.id === editingOfficer.id ? normalized : o))
        );
        toast("Officer updated successfully");
      } else {
        const res = await createOfficer(payload);
        const created = res?.data?.officer || res?.data;
        const normalized: Officer = {
          id: created._id,
          staffName: created.staffName,
          employeeCode: created.employeeCode,
          phoneNumber: created.phoneNumber,
          email: created.email,
          address: created.address,
          siaLicenseNumber: created.siaLicenseNumber,
          licenseExpiryDate: created.licenseExpiryDate,
          visaType: created.visaType,
          visaExpiryDate: created.visaExpiryDate,
          status: created.status || "active",
          serviceRates: created.serviceRates || [],
        };
        setOfficers((prev) => [...prev, normalized]);
        toast("Officer added successfully");
      }

      form.reset({
        staffName: "",
        employeeCode: "",
        phoneNumber: "",
        email: "",
        password: undefined,
        address: "",
        siaLicenseNumber: "",
        licenseExpiryDate: "",
        visaType: "",
        visaExpiryDate: "",
        status: "active",
      });
      setServiceRates(masterServices.map((m) => ({ ...m })));
      setShowPassword(false);
      setIsDialogOpen(false);
      setEditingOfficer(null);
    } catch (error) {
      toast("Something went wrong. Please try again.");
    }
  };

  const handleEdit = (officer: Officer) => {
    setEditingOfficer(officer);
    form.reset({
      staffName: officer.staffName,
      employeeCode: officer.employeeCode,
      phoneNumber: officer.phoneNumber,
      email: officer.email,
      password: undefined,
      address: officer.address,
      siaLicenseNumber: officer.siaLicenseNumber,
      licenseExpiryDate: formatDateForInput(officer.licenseExpiryDate),
      visaType: officer.visaType,
      visaExpiryDate: formatDateForInput(officer.visaExpiryDate),
      status: officer.status,
    });
    setServiceRates(mergeRates(masterServices, officer.serviceRates));
    setShowPassword(false);
    setIsDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!id) {
      toast("Missing ID");
      return;
    }
    try {
      await deleteOfficer(id);
      setOfficers((prev) => prev.filter((o) => o.id !== id));
      toast("Deleted successfully");
    } catch (error) {
      toast("Failed to delete officer");
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            Security Officers
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Manage security personnel, credentials, and service rates
          </p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingOfficer(null);
                form.reset({
                  staffName: "",
                  phoneNumber: "",
                  email: "",
                  password: undefined,
                  address: "",
                  siaLicenseNumber: "",
                  licenseExpiryDate: "",
                  visaType: "",
                  visaExpiryDate: "",
                  status: "active",
                });
                setServiceRates(masterServices.map((m) => ({ ...m })));
                setShowPassword(false);
              }}
              className="w-full sm:w-auto"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Officer
            </Button>
          </DialogTrigger>

          {/* Wider dialog + 2-col form */}
          <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingOfficer ? "Edit Officer" : "Add New Officer"}
              </DialogTitle>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-6"
              >
                {/* Core details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="staffName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Staff Name</FormLabel>
                        <FormControl>
                          <Input placeholder="Enter staff name" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="phoneNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Phone Number</FormLabel>
                        <FormControl>
                          <Input placeholder="Enter phone number" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <Input
                            type="email"
                            placeholder="Enter email address"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Password (optional on edit) */}
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Password{" "}
                          {editingOfficer && (
                            <span className="text-muted-foreground">
                              (leave blank to keep)
                            </span>
                          )}
                        </FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Input
                              type={showPassword ? "text" : "password"}
                              placeholder={
                                editingOfficer
                                  ? "Leave blank to keep current password"
                                  : "Enter password"
                              }
                              value={field.value ?? ""}
                              onChange={(e) =>
                                field.onChange(e.target.value || undefined)
                              }
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((s) => !s)}
                              className="absolute right-3 top-2.5 text-muted-foreground"
                              aria-label={
                                showPassword ? "Hide password" : "Show password"
                              }
                            >
                              {showPassword ? (
                                <EyeOff size={18} />
                              ) : (
                                <Eye size={18} />
                              )}
                            </button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="siaLicenseNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>SIA Licence Number</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter SIA licence number"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="licenseExpiryDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Licence Expiry Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="visaType"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Visa Type</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select visa type" />
                          </SelectTrigger>
                          <SelectContent>
                            {VISA_TYPES.map((type) => (
                              <SelectItem key={type} value={type}>
                                {type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="visaExpiryDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Visa Expiry Date</FormLabel>
                        <FormControl>
                          <Input type="date" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="employeeCode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Employee Code</FormLabel>
                        <FormControl>
                          <Input placeholder="Enter employee code" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Status</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select status" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="active">Active</SelectItem>
                            <SelectItem value="blocked">Blocked</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Address spans two columns */}
                  <FormField
                    control={form.control}
                    name="address"
                    render={({ field }) => (
                      <FormItem className="sm:col-span-2">
                        <FormLabel>Address</FormLabel>
                        <FormControl>
                          <Textarea
                            placeholder="Enter complete address"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Services for this officer */}
                <div className="space-y-2">
                  <div className="text-lg font-semibold">
                    Officer Service Rates
                  </div>
                  <ServiceRatesEditor
                    serviceRates={serviceRates}
                    setServiceRates={setServiceRates}
                    master={masterServices}
                    maxHeight={260}
                    loading={servicesLoading}
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <Button type="submit" className="flex-1">
                    {editingOfficer ? "Update" : "Add"} Officer
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name, email, or licence number..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full sm:max-w-sm"
        />
      </div>

      {/* Grid / Loading / Empty */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="pb-3">
                <div className="h-5 w-40 bg-muted rounded" />
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="h-4 w-full bg-muted rounded" />
                <div className="h-4 w-2/3 bg-muted rounded" />
                <div className="h-6 w-28 bg-muted rounded" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredOfficers.length === 0 ? (
        <div className="text-center py-12 border rounded-lg">
          <p className="text-sm text-muted-foreground">
            No officers found. Try adjusting your search.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredOfficers.map((officer) => (
            <Card key={officer.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-primary/10 rounded-lg flex-shrink-0">
                      <UserCheck className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-lg truncate">
                        {officer.staffName}
                      </CardTitle>
                      <p className="text-sm text-muted-foreground">
                        Employee Code: {officer.employeeCode}
                      </p>

                      <div className="flex items-center gap-2 mt-1 min-w-0">
                        <BadgeIcon className="h-3 w-3 flex-shrink-0" />
                        <span className="text-sm text-muted-foreground truncate">
                          {officer.siaLicenseNumber}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start">
                    {/* Status badge */}
                    <span
                      className={`inline-flex items-center px-2 py-1 rounded-full text-xs font-medium ${
                        officer.status === "active"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-800"
                      }`}
                      title="Account Status"
                    >
                      {officer.status === "active" ? "Active" : "Blocked"}
                    </span>

                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleEdit(officer)}
                      aria-label="Edit officer"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleDelete(officer.id)}
                      aria-label="Delete officer"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Email</p>
                    <p className="font-medium break-all">{officer.email}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Phone</p>
                    <p className="font-medium">{officer.phoneNumber}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Licence Expiry</p>
                    <p className="font-medium">
                      {formatDate(officer.licenseExpiryDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Visa Type</p>
                    <p className="font-medium">{officer.visaType}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-muted-foreground">Address</p>
                    <p className="font-medium">{officer.address}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Visa Expiry</p>
                    <p className="font-medium">
                      {formatDate(officer.visaExpiryDate)}
                    </p>
                  </div>
                </div>

                {/* Officer service rate chips (scrollable) */}
                <div className="flex flex-wrap gap-2 mt-3 max-h-24 overflow-y-auto pr-1 bl-scroll">
                  {(officer.serviceRates || []).map((s) => (
                    <span
                      key={s.serviceKey}
                      className="text-xs bg-muted px-2 py-1 rounded-full"
                    >
                      {s.label}: {s.currency} {Number(s.rate || 0).toFixed(2)}
                    </span>
                  ))}
                  {(officer.serviceRates || []).length === 0 && (
                    <span className="text-xs text-muted-foreground">
                      No service rates set for this officer.
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default Officers;
