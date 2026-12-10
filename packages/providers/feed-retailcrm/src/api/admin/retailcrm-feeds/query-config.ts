export const retailcrmFeedListFields = [
  "id",
  "title",
  "file_name",
  "file_key",
  "is_active",
  "schedule",
  "last_export_at",
  "last_error",
  "last_error_at",
  "created_at",
  "updated_at",
]

export const retailcrmFeedRetrieveFields = [...retailcrmFeedListFields, "settings"]

export const listTransformQueryConfig = {
  defaults: retailcrmFeedListFields,
  defaultLimit: 20,
  isList: true,
}

export const retrieveTransformQueryConfig = {
  defaults: retailcrmFeedRetrieveFields,
  isList: false,
}
