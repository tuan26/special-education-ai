/**
 * Timeline sub-module of `students` (T033). Re-exported through modules/students/index.ts by the students lane;
 * importing this file registers every 002 event type (types-002.ts).
 */
import "./types-002.ts";

export {
  registerTimelineEventType,
  getTimelineEventType,
  listTimelineEventTypes,
  type TimelineEventTypeDef,
  type TimelineSensitivity,
} from "./registry.ts";
export { TIMELINE_TYPES_002 } from "./types-002.ts";
export {
  appendTimelineEvent,
  queryTimeline,
  type TimelineEventInput,
  type TimelineEventView,
  type TimelineFilter,
} from "./timeline.ts";
