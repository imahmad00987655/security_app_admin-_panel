import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Users,
  Building,
  UserCheck,
  Calendar,
  Shield,
  TrendingUp,
} from "lucide-react";
import { StatsCard } from "./StatsCard";
import { RecentActivity } from "./RecentActivity";
import { getDashboardData } from "@/services/admin";
import { toast } from "sonner";

const Dashboard = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const res = await getDashboardData();
        setStats(res.data);
      } catch (error) {
        toast.error("Failed to fetch dashboard data");
      }
    };
    fetchStats();
  }, []);

  if (!stats) {
    return <div className="p-6">Loading...</div>;
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            Security Control Center
          </h1>
          <p className="text-muted-foreground">
            Monitor and manage your security operations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="pulse-glow">
            <Shield className="h-3 w-3 mr-1" />
            System Active
          </Badge>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatsCard
          title="Site Owners"
          value={stats.siteOwners.count}
          icon={Users}
          trend={stats.siteOwners.change}
          className="col-span-1"
        />
        <StatsCard
          title="Protected Sites"
          value={stats.protectedSites.count}
          icon={Building}
          trend={stats.protectedSites.change}
          className="col-span-1"
        />
        <StatsCard
          title="Security Officers"
          value={stats.securityOfficers.count}
          icon={UserCheck}
          trend={stats.securityOfficers.change}
          className="col-span-1"
        />
        <StatsCard
          title="Active Shifts"
          value={stats.activeShifts.count}
          icon={Calendar}
          trend={stats.activeShifts.status}
          className="col-span-1"
        />
        <StatsCard
          title="Monthly Revenue"
          value={`£${stats.monthlyRevenue.amount.toLocaleString()}`}
          icon={TrendingUp}
          trend={stats.monthlyRevenue.change}
          className="col-span-2"
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Recent Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            <RecentActivity activities={stats.recentActivities} />
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <button
                onClick={() => navigate("/site-owners")}
                className="p-4 border rounded-lg hover:bg-accent transition-colors text-left"
              >
                <Users className="h-6 w-6 mb-2 text-primary" />
                <div className="font-medium">Add Site Owner</div>
                <div className="text-sm text-muted-foreground">
                  Register new client
                </div>
              </button>
              <button
                onClick={() => navigate("/sites")}
                className="p-4 border rounded-lg hover:bg-accent transition-colors text-left"
              >
                <Building className="h-6 w-6 mb-2 text-primary" />
                <div className="font-medium">Add Site</div>
                <div className="text-sm text-muted-foreground">
                  Register new location
                </div>
              </button>
              <button
                onClick={() => navigate("/officers")}
                className="p-4 border rounded-lg hover:bg-accent transition-colors text-left"
              >
                <UserCheck className="h-6 w-6 mb-2 text-primary" />
                <div className="font-medium">Add Officer</div>
                <div className="text-sm text-muted-foreground">
                  Register new staff
                </div>
              </button>
              <button
                onClick={() => navigate("/shifts")}
                className="p-4 border rounded-lg hover:bg-accent transition-colors text-left"
              >
                <Calendar className="h-6 w-6 mb-2 text-primary" />
                <div className="font-medium">Schedule Shift</div>
                <div className="text-sm text-muted-foreground">
                  Assign officer duties
                </div>
              </button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Dashboard;
