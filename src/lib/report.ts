export const REPORT_REASONS = {
  minor: "Suspeita de menor de idade",
  consent: "Publicado sem consentimento",
  copyright: "Direitos autorais",
  other: "Outro problema",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
