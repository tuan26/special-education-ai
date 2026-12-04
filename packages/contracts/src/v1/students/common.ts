import { z } from "zod";

/** Per-child access levels (contracts/permissions.md §3, data-model.md §3.1). */
export const AccessLevel = z.enum(["S0", "S1", "S2", "S2F", "S3M", "S3", "P0"]);
export type AccessLevel = z.infer<typeof AccessLevel>;

/** Information sources (FR-042, research R2-20). N6 is locked (never chosen by hand); SYSTEM only for timeline events. */
export const SourceCode = z.enum([
  "N1_EXTERNAL_PROFESSIONAL",
  "N2_EDUCATIONAL_ASSESSMENT",
  "N3_TEACHER_OBSERVATION",
  "N4_PARENT_REPORTED",
  "N5_SPECIALIST_JUDGEMENT",
  "N6_AI_SUGGESTED",
  "SYSTEM",
]);
export type SourceCode = z.infer<typeof SourceCode>;

/** The 9 development domains (research R2-20); codes never change meaning and are never reused. */
export const DevelopmentDomainCode = z.enum([
  "COMMUNICATION",
  "SOCIAL_INTERACTION",
  "PLAY_ENGAGEMENT",
  "SELF_CARE",
  "MOTOR",
  "LEARNING_SKILLS",
  "EMOTION_REGULATION",
  "ADAPTIVE",
  "SENSORY",
]);
export type DevelopmentDomainCode = z.infer<typeof DevelopmentDomainCode>;
