export const feedListFields = [
  "id",
  "provider_id",
  "integration_id",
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

export const feedRetrieveFields = [...feedListFields, "settings"]

export const listTransformQueryConfig = {
  defaults: feedListFields,
  defaultLimit: 20,
  isList: true,
}

export const retrieveTransformQueryConfig = {
  defaults: feedRetrieveFields,
  isList: false,
}
