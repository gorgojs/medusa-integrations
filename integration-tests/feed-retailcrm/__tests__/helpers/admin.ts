import type { MedusaContainer } from "@medusajs/framework/types"
import jwt from "jsonwebtoken"

/**
 * Creates an admin user and returns the Authorization header for it, the way the
 * feed-yandex specs do.
 */
export const createAdminHeaders = async (
  container: MedusaContainer,
  email = "admin@test.com"
): Promise<Record<string, string>> => {
  const auth: any = container.resolve("auth")
  const userService: any = container.resolve("user")

  const user = await userService.createUsers({ email })
  const authIdentity = await auth.createAuthIdentities({
    provider_identities: [
      {
        provider: "emailpass",
        entity_id: email,
        provider_metadata: { password: "supersecret" },
      },
    ],
    app_metadata: { user_id: user.id },
  })

  const token = jwt.sign(
    {
      actor_id: user.id,
      actor_type: "user",
      auth_identity_id: authIdentity.id,
    },
    "supersecret",
    { expiresIn: "1d" }
  )

  return { authorization: `Bearer ${token}` }
}
