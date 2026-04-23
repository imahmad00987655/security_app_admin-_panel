import React, { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  Plus,
  Edit,
  Trash2,
  Search,
  Shield,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  RefreshCw,
} from "lucide-react";

import { toast } from "@/components/ui/sonner";
import { useIsMobile } from "@/hooks/use-mobile";

// ⬇️ Replace these with your actual service functions / paths
import {
  getSubUsers,
  createSubUser,
  updateSubUser,
  deleteSubUser,
  toggleBlockSubUser,
} from "@/services/subUsers";

// ---------- Schema & Types ----------
const subUserSchema = z.object({
  fullName: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Enter a valid email"),
  phone: z
    .string()
    .min(10, "Phone must have at least 10 digits")
    .regex(/^[\d\s+()-]+$/, "Only digits and + ( ) - allowed"),
  role: z.enum(["admin", "manager", "staff", "viewer"], {
    required_error: "Select a role",
  }),
  status: z.enum(["active", "blocked"]).default("active"),
  notes: z.string().optional(),
  // Password is required on create, optional on edit
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional(),
});

type SubUserForm = z.infer<typeof subUserSchema>;
type SubUser = SubUserForm & {
  id: string;
  createdAt?: string;
  updatedAt?: string;
};

// ---------- Utilities ----------
function toISODateTime(ts?: string | Date) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "";
  }
}

// ---------- Component ----------
const ManageSubUsers: React.FC = () => {
  const isMobile = useIsMobile();

  const [users, setUsers] = useState<SubUser[]>([]);
  const [loading, setLoading] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SubUser | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [resetPasswordMode, setResetPasswordMode] = useState(false);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const form = useForm<SubUserForm>({
    resolver: zodResolver(subUserSchema),
    defaultValues: {
      fullName: "",
      email: "",
      phone: "",
      role: "viewer",
      status: "active",
      notes: "",
      password: "",
    },
  });

  // ---------- Fetch ----------
  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await getSubUsers();

      const payload = Array.isArray(res)
        ? res
        : Array.isArray((res as any)?.data)
        ? (res as any).data
        : Array.isArray((res as any)?.data?.data)
        ? (res as any).data.data
        : Array.isArray((res as any)?.data?.result)
        ? (res as any).data.result
        : [];

      const normalized = payload.map((u: any) => ({
        ...u,
        id: u.id || u._id,
      }));

      setUsers(normalized);
    } catch (e: any) {
      toast.error("Failed to load users.");
    } finally {
      console.groupEnd();
      setLoading(false);
    }
  };
  useEffect(() => {
    fetchUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Filters ----------
  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchesSearch =
        !s ||
        u.fullName.toLowerCase().includes(s) ||
        u.email.toLowerCase().includes(s) ||
        u.phone.toLowerCase().includes(s);
      const matchesRole = roleFilter === "all" || u.role === roleFilter;
      const matchesStatus = statusFilter === "all" || u.status === statusFilter;
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  // ---------- Handlers ----------
  const onSubmit = async (data: SubUserForm) => {
    try {
      if (editing) {
        // Make password optional on edit unless resetPasswordMode is on
        const payload = {
          ...data,
          ...(resetPasswordMode
            ? { password: data.password }
            : { password: undefined }),
        };

        const res = await updateSubUser(editing.id, payload);
        const updated = {
          ...(res?.data ?? {}),
          id: res?.data?.id || editing.id,
        };
        setUsers((prev) =>
          prev.map((u) => (u.id === editing.id ? updated : u))
        );
        toast.success("User updated.");
      } else {
        if (!data.password) {
          toast.error("Password is required for new users.");
          return;
        }
        const res = await createSubUser(data);
        const created = {
          ...(res?.data ?? {}),
          id: res?.data?.id || res?.data?._id,
        };
        setUsers((prev) => [created, ...prev]);
        toast.success("User created.");
      }

      form.reset();
      setEditing(null);
      setResetPasswordMode(false);
      setDialogOpen(false);
      setShowPassword(false);
    } catch (e: any) {
      const msg = e?.response?.data?.message || "Something went wrong.";
      toast.error(msg);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setResetPasswordMode(false);
    setShowPassword(false);
    form.reset({
      fullName: "",
      email: "",
      phone: "",
      role: "viewer",
      status: "active",
      notes: "",
      password: "",
    });
    setDialogOpen(true);
  };

  const openEdit = (user: SubUser) => {
    setEditing(user);
    setResetPasswordMode(false);
    setShowPassword(false);
    form.reset({
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role as any,
      status: user.status as any,
      notes: user.notes ?? "",
      password: "", // left blank; optional unless resetting
    });
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteSubUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
      toast.success("User deleted.");
    } catch {
      toast.error("Failed to delete user.");
    }
  };

  const handleToggleBlock = async (user: SubUser) => {
    const optimistic = user.status === "active" ? "blocked" : "active";
    setUsers((prev) =>
      prev.map((u) => (u.id === user.id ? { ...u, status: optimistic } : u))
    );
    try {
      await toggleBlockSubUser(user.id);
      toast.success(
        optimistic === "blocked" ? "User blocked." : "User unblocked."
      );
    } catch {
      // revert
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, status: user.status } : u))
      );
      toast.error("Failed to change status.");
    }
  };

  // ---------- UI ----------
  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Manage Sub-Users</h1>
          <p className="text-muted-foreground">
            Create, edit, block/unblock and remove admin sub-users.
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={fetchUsers} variant="outline">
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4 mr-2" />
                Add Sub-User
              </Button>
            </DialogTrigger>
            <DialogContent className="w-[95vw] max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>
                  {editing ? "Edit Sub-User" : "Add New Sub-User"}
                </DialogTitle>
                <DialogDescription>
                  {editing
                    ? "Update details, optionally reset password."
                    : "Fill the form to create a new sub-user."}
                </DialogDescription>
              </DialogHeader>

              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="fullName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Full Name</FormLabel>
                          <FormControl>
                            <Input placeholder="e.g. Jhon Due" {...field} />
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
                              placeholder="name@company.com"
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="phone"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Phone</FormLabel>
                          <FormControl>
                            <Input placeholder="+44 7700 900123" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="role"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Role</FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select a role" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="admin">Admin</SelectItem>
                              <SelectItem value="manager">Manager</SelectItem>
                              <SelectItem value="staff">Staff</SelectItem>
                              <SelectItem value="viewer">Viewer</SelectItem>
                            </SelectContent>
                          </Select>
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
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select status" />
                              </SelectTrigger>
                            </FormControl>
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

                  {/* Notes */}
                  <FormField
                    control={form.control}
                    name="notes"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Notes (optional)</FormLabel>
                        <FormControl>
                          <Textarea placeholder="Internal notes…" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Password (create or reset) */}
                  {editing ? (
                    <Card className="border-dashed">
                      <CardHeader className="py-3">
                        <CardTitle className="text-base">
                          Reset Password (optional)
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-sm text-muted-foreground">
                            Enable to set a new password for this user.
                          </p>
                          <Button
                            type="button"
                            variant={resetPasswordMode ? "default" : "outline"}
                            onClick={() => {
                              setResetPasswordMode((s) => !s);
                              form.setValue("password", "");
                            }}
                            size="sm"
                          >
                            {resetPasswordMode ? "Disable" : "Enable"}
                          </Button>
                        </div>
                        {resetPasswordMode && (
                          <FormField
                            control={form.control}
                            name="password"
                            rules={{ required: resetPasswordMode }}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>New Password</FormLabel>
                                <FormControl>
                                  <div className="relative">
                                    <Input
                                      type={showPassword ? "text" : "password"}
                                      placeholder="Enter new password"
                                      {...field}
                                    />
                                    <button
                                      type="button"
                                      className="absolute right-3 top-2.5 text-muted-foreground"
                                      onClick={() => setShowPassword((s) => !s)}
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
                        )}
                      </CardContent>
                    </Card>
                  ) : (
                    <FormField
                      control={form.control}
                      name="password"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Password</FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Input
                                type={showPassword ? "text" : "password"}
                                placeholder="At least 8 characters"
                                {...field}
                              />
                              <button
                                type="button"
                                className="absolute right-3 top-2.5 text-muted-foreground"
                                onClick={() => setShowPassword((s) => !s)}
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
                  )}

                  <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <Button type="submit" className="flex-1">
                      {editing ? "Update User" : "Create User"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setDialogOpen(false);
                        setEditing(null);
                        setResetPasswordMode(false);
                        setShowPassword(false);
                        form.reset();
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, email, or phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger>
            <SelectValue placeholder="Filter by role" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="manager">Manager</SelectItem>
            <SelectItem value="staff">Staff</SelectItem>
            <SelectItem value="viewer">Viewer</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger>
            <SelectValue placeholder="Filter by status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="blocked">Blocked</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table (desktop) / Cards (mobile) */}
      {!isMobile ? (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[28%]">User</TableHead>
                  <TableHead className="w-[18%]">Role</TableHead>
                  <TableHead className="w-[14%]">Status</TableHead>
                  <TableHead className="w-[22%]">Created</TableHead>
                  <TableHead className="text-right w-[18%]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-8 text-center text-muted-foreground"
                    >
                      Loading…
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="py-8 text-center text-muted-foreground"
                    >
                      No users found.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <div className="flex items-start gap-3">
                          <div className="p-2 bg-primary/10 rounded-lg">
                            <Shield className="h-5 w-5 text-primary" />
                          </div>
                          <div className="space-y-0.5">
                            <div className="font-medium">{u.fullName}</div>
                            <div className="text-xs text-muted-foreground break-all">
                              {u.email}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {u.phone}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="capitalize">{u.role}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            u.status === "active" ? "default" : "destructive"
                          }
                        >
                          {u.status}
                        </Badge>
                      </TableCell>
                      <TableCell>{toISODateTime(u.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEdit(u)}
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant={
                              u.status === "active" ? "outline" : "default"
                            }
                            size="sm"
                            onClick={() => handleToggleBlock(u)}
                          >
                            {u.status === "active" ? (
                              <>
                                <Lock className="h-4 w-4 mr-1" /> Block
                              </>
                            ) : (
                              <>
                                <Unlock className="h-4 w-4 mr-1" /> Unblock
                              </>
                            )}
                          </Button>
                          <ConfirmDelete onConfirm={() => handleDelete(u.id)}>
                            <Button variant="outline" size="sm">
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </ConfirmDelete>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {loading ? (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                Loading…
              </CardContent>
            </Card>
          ) : filtered.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">
                No users found.
              </CardContent>
            </Card>
          ) : (
            filtered.map((u) => (
              <Card key={u.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg">
                        <Shield className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-base">
                          {u.fullName}
                        </CardTitle>
                        <div className="text-xs text-muted-foreground break-all">
                          {u.email}
                        </div>
                      </div>
                    </div>
                    <Badge
                      variant={
                        u.status === "active" ? "default" : "destructive"
                      }
                    >
                      {u.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Role</span>
                    <span className="font-medium capitalize">{u.role}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Phone</span>
                    <span className="font-medium">{u.phone}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Created</span>
                    <span className="font-medium">
                      {toISODateTime(u.createdAt)}
                    </span>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => openEdit(u)}
                    >
                      <Edit className="h-4 w-4 mr-1" /> Edit
                    </Button>
                    <Button
                      size="sm"
                      className="flex-1"
                      variant={u.status === "active" ? "outline" : "default"}
                      onClick={() => handleToggleBlock(u)}
                    >
                      {u.status === "active" ? (
                        <>
                          <Lock className="h-4 w-4 mr-1" /> Block
                        </>
                      ) : (
                        <>
                          <Unlock className="h-4 w-4 mr-1" /> Unblock
                        </>
                      )}
                    </Button>
                    <ConfirmDelete onConfirm={() => handleDelete(u.id)}>
                      <Button variant="outline" size="sm" className="flex-1">
                        <Trash2 className="h-4 w-4 mr-1 text-destructive" />{" "}
                        Delete
                      </Button>
                    </ConfirmDelete>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default ManageSubUsers;

/* ---------------- Small helper: confirm delete dialog ---------------- */

const ConfirmDelete: React.FC<{
  children: React.ReactNode;
  onConfirm: () => void;
  title?: string;
  description?: string;
}> = ({
  children,
  onConfirm,
  title = "Delete user?",
  description = "This action cannot be undone.",
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              onConfirm();
              setOpen(false);
            }}
          >
            Delete
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
