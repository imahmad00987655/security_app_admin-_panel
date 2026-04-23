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
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Plus,
  Edit,
  Trash2,
  Search,
  Settings,
  Clock,
  MapPin,
} from "lucide-react";
import { toast } from "@/components/ui/sonner";
import {
  getServices,
  createService,
  updateService,
  deleteService,
} from "@/services/services";

// ---------------------------
// Schema & Types
// ---------------------------
const serviceSchema = z.object({
  serviceName: z.string().min(2, "Service name must be at least 2 characters"),
  description: z.string().min(10, "Description must be at least 10 characters"),
  serviceType: z.enum(["per-hour", "per-visit"]),
});

type ServiceForm = z.infer<typeof serviceSchema>;

type Service = ServiceForm & {
  id: string; // normalized server _id
  siteName?: string;
};

// ---------------------------
// Component
// ---------------------------
const Services: React.FC = () => {
  const [services, setServices] = useState<Service[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const form = useForm<ServiceForm>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      serviceName: "",
      description: "",
      serviceType: "per-hour",
    },
  });

  // ---------------------------
  // Data Fetch
  // ---------------------------
  useEffect(() => {
    const fetchData = async () => {
      try {
        setIsLoading(true);
        const servicesResponse = await getServices();
        const list = Array.isArray(servicesResponse?.data)
          ? servicesResponse.data
          : servicesResponse?.data?.data || [];

        const normalized: Service[] = list.map((s: any) => ({
          id: s._id,
          serviceName: s.serviceName,
          description: s.description,
          serviceType: s.serviceType,
          siteName: s.siteName,
        }));
        setServices(normalized);
      } catch (e) {
        console.error(e);
        toast("Failed to fetch services");
      } finally {
        setIsLoading(false);
      }
    };
    fetchData();
  }, []);

  // ---------------------------
  // Helpers
  // ---------------------------
  const filteredServices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return services.filter((s) => {
      const matchesSearch = !q
        ? true
        : s.serviceName.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q);
      const matchesType = filterType === "all" || s.serviceType === filterType;
      return matchesSearch && matchesType;
    });
  }, [services, searchTerm, filterType]);

  const ServiceTypeIcon = (type: string) =>
    type === "per-hour" ? Clock : MapPin;
  const serviceTypeBadge = (type: string) =>
    type === "per-hour"
      ? "bg-blue-100 text-blue-800"
      : "bg-emerald-100 text-emerald-800";

  // ---------------------------
  // CRUD Handlers
  // ---------------------------
  const onSubmit = async (data: ServiceForm) => {
    try {
      if (editingService) {
        await updateService(editingService.id, { ...data, cost: Number(0) });
        setServices((prev) =>
          prev.map((s) => (s.id === editingService.id ? { ...s, ...data } : s))
        );
        toast("Service updated successfully");
      } else {
        const res = await createService({ ...data, cost: Number(0) });
        const saved = (res?.data?.service ?? res?.service) as any;
        if (!saved?._id) {
          console.error("createService unexpected response:", res);
          toast("Create response invalid");
          return;
        }
        setServices((prev) => [
          ...prev,
          {
            id: saved._id,
            serviceName: saved.serviceName,
            description: saved.description,
            serviceType: saved.serviceType,
            siteName: saved.siteName,
          },
        ]);
        toast("Service added successfully");
      }
    } catch (e) {
      console.error(e);
      toast("Something went wrong");
    } finally {
      form.reset({ serviceName: "", description: "", serviceType: "per-hour" });
      setIsDialogOpen(false);
      setEditingService(null);
    }
  };

  const handleEdit = (service: Service) => {
    setEditingService(service);
    form.reset({
      serviceName: service.serviceName,
      description: service.description,
      serviceType: service.serviceType,
    });
    setIsDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteService(id);
      setServices((prev) => prev.filter((s) => s.id !== id));
      toast("Service removed successfully");
    } catch (e) {
      console.error(e);
      toast("Failed to delete service");
    }
  };

  // ---------------------------
  // Render
  // ---------------------------
  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Services</h1>
          <p className="text-muted-foreground">
            Manage security services for each site
          </p>
        </div>

        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditingService(null);
                form.reset({
                  serviceName: "",
                  description: "",
                  serviceType: "per-hour",
                });
              }}
            >
              <Plus className="h-4 w-4 mr-2" /> Add Service
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingService ? "Edit Service" : "Add New Service"}
              </DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-4"
              >
                <FormField
                  control={form.control}
                  name="serviceName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Service Name</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., Security Patrol" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Describe the service details"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="serviceType"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel>Service Type</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                          className="flex flex-col space-y-1"
                        >
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="per-hour" id="per-hour" />
                            <Label htmlFor="per-hour">Per Hour</Label>
                          </div>
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="per-visit" id="per-visit" />
                            <Label htmlFor="per-visit">Per Visit</Label>
                          </div>
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="flex gap-2 pt-2">
                  <Button type="submit" className="flex-1">
                    {editingService ? "Update" : "Add"} Service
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

      {/* Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search services..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full sm:w-72"
          />
        </div>
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Filter by type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="per-hour">Per Hour</SelectItem>
            <SelectItem value="per-visit">Per Visit</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="pb-3">
                <div className="h-5 w-32 bg-muted rounded" />
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="h-4 w-full bg-muted rounded" />
                <div className="h-4 w-2/3 bg-muted rounded" />
                <div className="h-6 w-24 bg-muted rounded" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="text-center py-12 border rounded-lg">
          <p className="text-sm text-muted-foreground">
            No services found. Try adjusting your search or filters.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredServices.map((service) => {
            const Icon = ServiceTypeIcon(service.serviceType);
            return (
              <Card key={service.id} className="flex flex-col h-full">
                <CardHeader className="pb-3">
                  <div className="flex justify-between items-start">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg">
                        <Settings className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-lg line-clamp-1">
                          {service.serviceName}
                        </CardTitle>
                        {service.siteName && (
                          <p className="text-sm text-muted-foreground line-clamp-1">
                            {service.siteName}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 flex-1">
                  <p className="text-sm text-muted-foreground line-clamp-3">
                    {service.description}
                  </p>
                </CardContent>

                <div className="flex items-center justify-between px-4 pb-4">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${serviceTypeBadge(
                      service.serviceType
                    )}`}
                  >
                    <Icon className="h-3 w-3" />
                    {service.serviceType === "per-hour"
                      ? "Per Hour"
                      : "Per Visit"}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleEdit(service)}
                    >
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleDelete(service.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Services;
