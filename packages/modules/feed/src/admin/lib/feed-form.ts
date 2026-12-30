import { FILE_NAME_MAX, FILE_NAME_PATTERN } from "../../types/feed"
import type { Feed, FeedInput } from "../types"

export type FeedFields = Pick<Feed, "title" | "file_name" | "schedule" | "is_active">

export const isFileNameValid = (name: string | null): boolean =>
  !!name && name.length <= FILE_NAME_MAX && FILE_NAME_PATTERN.test(name)

/** Only what was changed goes to the API, which would not take the file name of an old feed. */
export const changedFields = (feed: FeedFields, form: FeedFields): FeedInput => {
  const title = form.title?.trim() ?? ""
  return {
    ...(title !== (feed.title ?? "") && { title }),
    ...(form.file_name !== feed.file_name && { file_name: form.file_name ?? "" }),
    ...(form.schedule !== feed.schedule && { schedule: form.schedule }),
    ...(form.is_active !== feed.is_active && { is_active: form.is_active }),
  }
}

export const canSaveFeed = (feed: FeedFields, form: FeedFields): boolean => {
  const { title, file_name } = changedFields(feed, form)
  return title !== "" && (file_name === undefined || isFileNameValid(file_name))
}
