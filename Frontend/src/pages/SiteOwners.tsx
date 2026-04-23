import { useEffect, useState, useMemo } from "react";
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

import { Switch } from "@/components/ui/switch";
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
  Building,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  getSiteOwners,
  createSiteOwner,
  updateSiteOwner,
  deleteSiteOwner,
} from "@/services/siteOwners";

const siteOwnerSchema = z.object({
  customerName: z
    .string()
    .min(2, "Customer name must be at least 2 characters"),
  contactName: z.string().min(2, "Contact name must be at least 2 characters"),
  email: z.string().email("Invalid email address"),
  // password optional on edit; if provided, must be >= 8
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional(),
  phoneNumber: z.string().min(10, "Phone number must be at least 10 digits"),
  address: z.string().min(5, "Address must be at least 5 characters"),
  postcode: z.string().min(3, "Postcode must be at least 3 characters"),
  status: z.enum(["active", "blocked"]),
  isAccessReport: z.boolean().default(false),
});

type SiteOwnerForm = z.infer<typeof siteOwnerSchema>;

type SiteOwner = SiteOwnerForm & {
  id: string;
};

// ---------- Component -------------
const SiteOwners: React.FC = () => {
  const isMobile = useIsMobile();
  const [siteOwners, setSiteOwners] = useState<SiteOwner[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingOwner, setEditingOwner] = useState<SiteOwner | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<SiteOwnerForm>({
    resolver: zodResolver(siteOwnerSchema),
    defaultValues: {
      customerName: "",
      contactName: "",
      email: "",
      password: undefined,
      phoneNumber: "",
      address: "",
      postcode: "",
      status: "active",
      isAccessReport: false,
    },
  });

  const fetchSiteOwners = async () => {
    try {
      setLoading(true);
      const res = await getSiteOwners();
      const list = Array.isArray(res?.data) ? res.data : res?.data?.data || [];
      const normalized: SiteOwner[] = list.map((o: any) => ({
        id: o._id,
        customerName: o.customerName,
        contactName: o.contactName,
        email: o.email,
        phoneNumber: o.phoneNumber,
        address: o.address,
        postcode: o.postcode,
        status: o.status,
        isAccessReport: !!o.isAccessReport,
        // don't bring back password
      }));
      setSiteOwners(normalized);
    } catch (err) {
      toast("Failed to fetch site owners");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSiteOwners();
  }, []);

  const filteredOwners = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return siteOwners;
    return siteOwners.filter(
      (o) =>
        o.customerName.toLowerCase().includes(q) ||
        o.contactName.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q)
    );
  }, [siteOwners, searchTerm]);

  const onSubmit = async (data: SiteOwnerForm) => {
    try {
      // If creating, require password
      if (!editingOwner && !data.password) {
        toast("Password is required for new users");
        return;
      }

      // Build payload; omit password if empty/undefined on update
      const payload: any = {
        customerName: data.customerName,
        contactName: data.contactName,
        email: data.email,
        phoneNumber: data.phoneNumber,
        address: data.address,
        postcode: data.postcode,
        status: data.status,
        isAccessReport: !!data.isAccessReport,
      };
      if (data.password && data.password.length >= 8) {
        payload.password = data.password;
      }

      if (editingOwner) {
        await updateSiteOwner(editingOwner.id, payload);
        toast("Site owner updated");
      } else {
        await createSiteOwner(payload);
        toast("Site owner added");
      }

      form.reset({
        customerName: "",
        contactName: "",
        email: "",
        password: undefined,
        phoneNumber: "",
        address: "",
        postcode: "",
        status: "active",
        isAccessReport: false,
      });
      setIsDialogOpen(false);
      setEditingOwner(null);
      fetchSiteOwners();
    } catch (err) {
      toast("Failed to save site owner");
    }
  };

  const handleEdit = (owner: SiteOwner) => {
    setEditingOwner(owner);
    form.reset({
      customerName: owner.customerName,
      contactName: owner.contactName,
      email: owner.email,
      password: undefined, // do not prefill
      phoneNumber: owner.phoneNumber,
      address: owner.address,
      postcode: owner.postcode,
      status: owner.status,
      isAccessReport: !!owner.isAccessReport,
    });
    setShowPassword(false);
    setIsDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSiteOwner(id);
      toast("Site owner deleted");
      fetchSiteOwners();
    } catch {
      toast("Failed to delete site owner");
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            Site Owners
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Manage client organizations and contacts
          </p>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingOwner(null);
                form.reset({
                  customerName: "",
                  contactName: "",
                  email: "",
                  password: undefined,
                  phoneNumber: "",
                  address: "",
                  postcode: "",
                  status: "active",
                  isAccessReport: false,
                });
                setShowPassword(false);
              }}
              className="w-full sm:w-auto"
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Site Owner
            </Button>
          </DialogTrigger>

          {/* Wider dialog + scroll */}
          <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editingOwner ? "Edit Site Owner" : "Add New Site Owner"}
              </DialogTitle>
            </DialogHeader>

            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                {/* 2-column grid layout */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="customerName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Customer Name</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter customer/company name"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="contactName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Contact Name</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="Enter contact person name"
                            {...field}
                          />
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
                  {/* Password with show/hide; optional on edit */}
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          Password{" "}
                          {editingOwner && (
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
                                editingOwner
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
                    name="postcode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Postcode</FormLabel>
                        <FormControl>
                          <Input placeholder="Enter postcode" {...field} />
                        </FormControl>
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
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <Button type="submit" className="flex-1">
                    {editingOwner ? "Update" : "Add"} Site Owner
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
          placeholder="Search by customer name, contact, or email..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full sm:max-w-sm"
        />
      </div>

      {/* Grid list */}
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
      ) : filteredOwners.length === 0 ? (
        <div className="text-center py-12 border rounded-lg">
          <p className="text-sm text-muted-foreground">
            No site owners found. Try adjusting your search.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredOwners.map((owner) => (
            <Card key={owner.id}>
              <CardHeader className="pb-3">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-primary/10 rounded-lg flex-shrink-0">
                      <Building className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-lg truncate">
                        {owner.customerName}
                      </CardTitle>
                      <p className="text-sm text-muted-foreground truncate">
                        Contact: {owner.contactName}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-start">
                    {/* Access badge */}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleEdit(owner)}
                    >
                      <Edit className="h-4 w-4" />
                      {!isMobile && <span className="ml-2">Edit</span>}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDelete(owner.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                      {!isMobile && <span className="ml-2">Delete</span>}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Email</p>
                    <p className="font-medium break-all">{owner.email}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Phone</p>
                    <p className="font-medium">{owner.phoneNumber}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-muted-foreground">Address</p>
                    <p className="font-medium">{owner.address}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Postcode</p>
                    <p className="font-medium">{owner.postcode}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Status</p>
                    <p className="font-medium capitalize">{owner.status}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default SiteOwners;
