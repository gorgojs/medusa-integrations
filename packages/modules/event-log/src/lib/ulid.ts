// One ULID generator per process, shared with the writers: ids stay monotonic across both.
export { isUlid, ulid, ulidTime } from "@gorgo/event-logger"
