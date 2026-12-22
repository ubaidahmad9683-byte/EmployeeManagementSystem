export interface Approver {
  approverId: string;
  employeeCode: string;
  approverName: string;
  departmentId: string | null;
  departmentName: string | null;
}

export interface ApproverEmployee {
  employeeCode: string;
  employeeName: string;
  hasLinkedAccount: boolean;
  hasActiveAccount: boolean;
}

export interface ApproverAccountLinkResult {
  hasActiveAccount: boolean;
}
