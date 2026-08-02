export type ValidationIssue = {
  severity: "error" | "warning";
  code: string;
  message: string;
  slot?: number;
  field?: string;
};
