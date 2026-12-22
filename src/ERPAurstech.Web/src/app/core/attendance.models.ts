export interface AttendanceDashboard {
  date: string;
  present: number;
  totalEmployees: number;
  absent: number;
  onLeave: number;
  withoutRecord: number;
  pendingRegularization: number;
  attendancePercentage: number;
  dailyTrend: AttendanceTrendPoint[];
}

export interface AttendanceTrendPoint {
  date: string;
  present: number;
  absent: number;
  halfDay: number;
  onLeave: number;
}

export interface AttendanceReportPage {
  items: AttendanceReportRow[];
  totalCount: number;
}

export interface AttendanceReportRow {
  employeeName: string;
  employeeCode: string;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  workingHours: number | null;
  status: string;
}
