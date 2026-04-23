import React from "react";
import { Badge } from "@/components/ui/badge";

export function RecentActivity({ activities }) {
  const getBadgeVariant = (type: string) => {
    switch (type) {
      case "success":
        return "default";
      case "warning":
        return "secondary";
      case "info":
        return "outline";
      default:
        return "outline";
    }
  };

  return (
    <div className="space-y-4 max-h-80 overflow-y-auto pr-2 custom-scrollbar">
      {activities && activities.length > 0 ? (
        activities.map((activity) => (
          <div
            key={activity.id}
            className="flex items-start gap-3 p-3 hover:bg-accent/50 rounded-lg transition-colors"
          >
            <div className="flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <p className="font-medium text-sm">{activity.action}</p>
                <Badge
                  variant={getBadgeVariant(activity.type)}
                  className="text-xs"
                >
                  {activity.type}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {activity.details}
              </p>
              <p className="text-xs text-muted-foreground">{activity.time}</p>
            </div>
          </div>
        ))
      ) : (
        <p className="text-sm text-muted-foreground text-center py-4">
          No recent activity
        </p>
      )}
    </div>
  );
}
