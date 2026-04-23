import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import NotFound from "./pages/NotFound";
import ProtectedRoute from "@/components/ProtectedRoute";
import Dashboard from "@/components/Dashboard";
import SiteOwners from "./pages/SiteOwners";
import Sites from "./pages/Sites";
import Officers from "./pages/Officers";
import Shifts from "./pages/Shifts";
import Services from "./pages/Services";
import ManageUser from "./pages/Manageuser";
import ChangePassword from "./pages/Changepassword";
import PrivacyPolicy from "./pages/PrivacyPolicy";
const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          {/* Public */}
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />

          {/* <Route path="/signup" element={<Signup />} /> */}

          {/* Protected layout */}
          <Route
            element={
              <ProtectedRoute>
                <Index />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/site-owners" element={<SiteOwners />} />
            <Route path="/sites" element={<Sites />} />
            <Route path="/officers" element={<Officers />} />
            <Route path="/shifts" element={<Shifts />} />
            <Route path="/services" element={<Services />} />
            <Route path="/manageuser" element={<ManageUser />} />
            <Route path="/changepassword" element={<ChangePassword />} />
          </Route>

          {/* 404 */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
