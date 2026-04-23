
export type LogEntry = {
  id: string;
  shiftId: string;
  timestamp: string;
  type: 'shift_start' | 'periodic_call' | 'incident' | 'shift_end' | 'general';
  title: string;
  description: string;
  officerId: string;
  officerName: string;
  location?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  resolved?: boolean;
  attachments?: string[];
};

export type ShiftLog = {
  id: string;
  shiftId: string;
  shiftDate: string;
  siteName: string;
  serviceName: string;
  entries: LogEntry[];
  totalEntries: number;
};
