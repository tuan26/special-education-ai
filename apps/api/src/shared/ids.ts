import { uuidv7 } from "uuidv7";

/** Non-sequential, time-ordered identifiers for every exposed resource (FR-024, R-21). */
export const newId = (): string => uuidv7();
