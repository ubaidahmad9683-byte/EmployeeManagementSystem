export interface Approver {
  approverId: string;
  employeeCode: string;
  approverName: string;
  departmentId: string | null;
  departmentName: string | null;
}

export interface ApproverEmployee {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentId: string | null;
  departmentName: string | null;
  hasLinkedAccount: boolean;
  hasActiveAccount: boolean;
}

export interface ApproverAccountLinkResult {
  hasActiveAccount: boolean;
}
