/** Generation intervals the admin offers, in minutes. */
export const scheduleIntervals: number[] = [10, 30, 60, 120, 180, 360, 720, 1440]

export const fileExtension = ".xml"

/** What the API accepts as a file name; it ends up in the public link. */
export const fileNamePattern = /^[a-z0-9_-]+$/

export const feedsPath = "/settings/retailcrm-feeds"
