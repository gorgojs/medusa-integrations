/**
 * Whether the journal could be read. `not_configured`: no readable storage is set up.
 * `rejected`: the storage refused the request (a key, a 4xx). `unreachable`: it did not answer.
 */
export type AdminEventLogState = "ok" | "not_configured" | "rejected" | "unreachable"
