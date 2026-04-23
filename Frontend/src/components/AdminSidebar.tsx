import {
  Building2,
  MapPin,
  Users,
  Calendar,
  Briefcase,
  LayoutDashboard,
  LogOut,
  Users2,
  LockIcon,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";

import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";

import { useState } from "react";
import Cookies from "js-cookie";

const items = [
  {
    title: "Dashboard",
    url: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    title: "Site Owners",
    url: "/site-owners",
    icon: Building2,
  },
  {
    title: "Sites",
    url: "/sites",
    icon: MapPin,
  },
  {
    title: "Officers",
    url: "/officers",
    icon: Users,
  },
  {
    title: "Shifts",
    url: "/shifts",
    icon: Calendar,
  },
  {
    title: "Services",
    url: "/services",
    icon: Briefcase,
  },
  {
    title: "Manage User",
    url: "/manageuser",
    icon: Users2,
  },
  {
    title: "Change Password",
    url: "/changepassword",
    icon: LockIcon,
  },
];

export function AdminSidebar() {
  const { state } = useSidebar();
  const location = useLocation();
  const isMobile = useIsMobile();
  const isCollapsed = state === "collapsed";

  const [showModal, setShowModal] = useState(false);
  const navigate = useNavigate();

  const handleLogout = () => setShowModal(true);

  const confirmLogout = () => {
    Cookies.remove("token");
    setShowModal(false);
    navigate("/");
  };

  const cancelLogout = () => setShowModal(false);

  return (
    <>
      <Sidebar
        className={`${
          isCollapsed ? "w-14" : "w-60"
        } transition-all duration-300`}
        collapsible="icon"
      >
        <SidebarContent>
          <div className="p-4">
            <div className="flex items-center gap-2">
              {!isCollapsed && (
                <div className="flex flex-col">
                  <h2 className="text-lg font-semibold text-sidebar-foreground">
                    SecureShield
                  </h2>
                  <p className="text-xs text-sidebar-foreground/70">
                    Control Center
                  </p>
                </div>
              )}
            </div>
          </div>

          <SidebarGroup>
            <SidebarGroupLabel className={isCollapsed ? "sr-only" : ""}>
              Navigation
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild>
                      <NavLink
                        to={item.url}
                        end
                        className={({ isActive }) =>
                          `flex items-center gap-2 rounded-lg px-3 py-2 transition-colors ${
                            isActive
                              ? "bg-sidebar-accent text-sidebar-accent-foreground"
                              : "hover:bg-sidebar-accent/50"
                          }`
                        }
                      >
                        <item.icon className="h-4 w-4 flex-shrink-0" />
                        {!isCollapsed && (
                          <span className="truncate">{item.title}</span>
                        )}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <div className="mt-auto p-4">
            <Button
              variant="outline"
              size={isCollapsed ? "icon" : "default"}
              onClick={handleLogout}
              className="w-full"
            >
              <LogOut className="h-4 w-4" />
              {!isCollapsed && <span className="ml-2">Logout</span>}
            </Button>
          </div>
        </SidebarContent>
      </Sidebar>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75">
          <div className="bg-zinc-900 rounded-lg shadow-lg p-6 w-full max-w-sm">
            <h2 className="text-lg font-semibold mb-2">Confirm Logout</h2>
            <p className="text-sm text-gray-600 mb-4">
              Are you sure you want to log out?
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={cancelLogout}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={confirmLogout}>
                Logout
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
