import React from "react";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AdminSidebar } from "@/components/AdminSidebar";
import Dashboard from "@/components/Dashboard";
import { SidebarTrigger } from "@/components/ui/sidebar";

import SiteOwners from "./SiteOwners";
import Sites from "./Sites";
import Officers from "./Officers";
import Shifts from "./Shifts";
import Services from "./Services";

import { useIsMobile } from "@/hooks/use-mobile";
import { Outlet } from "react-router-dom";

const Index = () => {
  const isMobile = useIsMobile();

  return (
    <SidebarProvider defaultOpen={!isMobile}>
      <div className="min-h-screen flex w-full bg-background">
        <AdminSidebar />
        <main className="flex-1 overflow-auto">
          {isMobile && (
            <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b bg-background px-4 lg:hidden">
              <SidebarTrigger />
              <h1 className="text-lg font-semibold">SecureShield</h1>
            </header>
          )}
          <div className={`${isMobile ? "px-4" : "px-6"} py-6`}>
            <Outlet /> {/* Where nested routes will be rendered */}
          </div>
        </main>
      </div>
    </SidebarProvider>
  );
};

export default Index;
