import { z } from "zod";

/** Every category id the analyzers can emit. Used to validate gate flags. */
export const KNOWN_CATEGORY_IDS = ["size", "build-config", "react-native", "flutter", "ios"] as const;

export const FindingSchema = z.object({
  id: z.string(),
  severity: z.enum(["info", "warn", "fail"]),
  title: z.string(),
  detail: z.string(),
  sizeImpactBytes: z.number().int().nonnegative().optional()
});

export const CategorySchema = z.object({
  id: z.string(),
  score: z.number().min(0).max(100),
  findings: z.array(FindingSchema)
});

export const NotApplicableSchema = z.object({
  id: z.string(),
  reason: z.string()
});

export const AuditReportSchema = z.object({
  artifact: z.object({
    path: z.string(),
    type: z.enum(["apk", "aab", "ipa", "unknown"]),
    sizeBytes: z.number().int().nonnegative(),
    framework: z.string()
  }),
  categories: z.array(CategorySchema),
  overallScore: z.number().min(0).max(100),
  notApplicable: z.array(NotApplicableSchema).default([])
});

export type Finding = z.infer<typeof FindingSchema>;
export type Category = z.infer<typeof CategorySchema>;
export type NotApplicable = z.infer<typeof NotApplicableSchema>;
export type AuditReport = z.infer<typeof AuditReportSchema>;
