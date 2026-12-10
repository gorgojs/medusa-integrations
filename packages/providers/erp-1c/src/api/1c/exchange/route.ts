import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import * as fs from "fs/promises";
import * as path from "path";
import { MedusaError, Modules } from "@medusajs/utils";
import { INTEGRATION_MODULE, IntegrationModuleService } from "@gorgo/medusa-integration";
import { ProviderKeys } from "../../../types";
import {
  decompressAndExtract,
  ensureUploadDir,
} from "../../../utils/exchange-utils";
import { UPLOAD_DIR } from "../../../data/constants";
import {
  AuthenticationInput,
  IAuthModuleService,
} from "@medusajs/framework/types";
import { onecImportWorkflow } from "../../../workflows/onec-import-workflow";
import { onecOffersWorkflow } from "../../../workflows/onec-offers-workflow";
import {
  bindExchangeRun,
  finishExchangeRun,
  markExchangeDirection,
  onecLog,
  startExchangeRun,
} from "../../../lib/exchange-run";
import {
  classifyExchangeFiles,
  importCatalogFiles,
  workflowForFilename,
} from "../../../lib/catalog-import";

/** Images 1C sends with the catalog, reported as one `exchange.file.received`. */
const IMAGE_FILE = /\.(jpe?g|png|gif|webp|bmp)$/i;

/** The files of the session directory, with their sizes, to the journal. */
async function reportReceivedFiles(
  log: ReturnType<typeof onecLog>,
  dir: string
): Promise<void> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  const images = { files: 0, bytes: 0 };
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const parent = (entry as any).parentPath ?? (entry as any).path ?? dir;
    const bytes = await fs
      .stat(path.join(parent, entry.name))
      .then((info) => info.size, () => 0);
    if (IMAGE_FILE.test(entry.name)) {
      images.files += 1;
      images.bytes += bytes;
      continue;
    }
    await log.event("exchange.file.received", { name: entry.name, bytes }, { message: `Received ${entry.name}` });
  }
  if (images.files) {
    await log.event(
      "exchange.file.received",
      { name: "images", ...images },
      { message: `Received ${images.files} images` }
    );
  }
}

function sendPlainTextResponse(
  res: MedusaResponse,
  statusCode: number,
  content: string
) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.status(statusCode).send(content);
}

const active1CSessions = new Set<string>();

function getSessionId(req: MedusaRequest): string | undefined {
  return req.cookies["medusa_1c_session_id"];
}

function isAuthValid(req: MedusaRequest) {
  const sessionId = getSessionId(req);
  return sessionId && active1CSessions.has(sessionId);
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const integrationService: IntegrationModuleService =
    req.scope.resolve(INTEGRATION_MODULE);

  const resolved = await integrationService.getResolvedOptions(
    ProviderKeys.ONEC
  );

  const { type, mode, filename } = req.query as {
    type?: string;
    mode?: string;
    filename?: string;
  };

  if (type === "catalog") {
    const sessionId = getSessionId(req);

    if (mode !== "checkauth") {
      if (!sessionId || !isAuthValid(req)) {
        onecLog(req.scope, mode).debug(
          "Authentication failed (1C session cookie missing or invalid)."
        );
        return sendPlainTextResponse(
          res,
          401,
          `failure\nAuthentication failed for ${mode}`
        );
      }

      // The session's exchange into the request's container before the first record: by it the
      // events of this request and of its workflows go under the exchange's `run_id`.
      bindExchangeRun(req.scope, sessionId);

      if (!resolved) {
        onecLog(req.scope, mode).warn("integration is not configured or disabled.");
        await finishExchangeRun(req.scope, sessionId, "failed", {
          mode,
          error: "1C integration is not configured or disabled",
        });
        return sendPlainTextResponse(
          res,
          503,
          "failure\n1C integration is not configured or disabled. Configure it in Settings -> Integrations."
        );
      }
    }

    switch (mode) {
      case "checkauth":
        let checkAuthValid = false;
        const authLog = onecLog(req.scope, "checkauth");
        // Without the login and password: every admin sees the integration's journal.
        let authFailure: "missing_credentials" | "invalid_credentials" | "error" =
          "missing_credentials";

        if (req.headers.authorization) {
          const authModuleService: IAuthModuleService = req.scope.resolve(
            Modules.AUTH
          );

          try {
            const [login, password] = Buffer.from(
              req.headers.authorization.split(" ")[1],
              "base64"
            )
              .toString()
              .split(":");

            if (login && password) {
              authFailure = "invalid_credentials";
              const { success, authIdentity, error } =
                await authModuleService.authenticate("emailpass", {
                  body: {
                    email: login,
                    password: password,
                  },
                  authScope: "admin",
                } as AuthenticationInput);

              if (success) {
                checkAuthValid = true;
                authLog.debug(`User '${login}' authenticated successfully.`);
              } else if (error) {
                // The login goes to stdout only, the journal event does not carry it.
                authLog.stdout.warn(`User '${login}' authentication failed: ${error}`);
                checkAuthValid = false;
              }
            }
          } catch (error: any) {
            authFailure = "error";
            authLog.debug(`Authentication attempt failed for user: ${error.message}`);
            checkAuthValid = false;
          }
        }

        if (!checkAuthValid) {
          authLog.debug(
            "Authentication failed (Invalid credentials or insufficient permissions)."
          );
          await authLog.event(
            "exchange.auth_failed",
            { reason: authFailure },
            { level: "warn", message: `1C authentication failed (${authFailure})` }
          );
          return sendPlainTextResponse(
            res,
            401,
            `failure\nAuthentication failed for ${mode}`
          );
        } else {
          const newCookieName = "medusa_1c_session_id";
          const newCookieValue = `sess_${Date.now()}_${Math.random()
            .toString(36)
            .substring(2, 15)}`;
          active1CSessions.add(newCookieValue);
          authLog.debug("New session started.");
          res.cookie(newCookieName, newCookieValue, {
            httpOnly: true,
            path: "/",
          });
          return sendPlainTextResponse(
            res,
            200,
            `success\n${newCookieName}\n${newCookieValue}`
          );
        }

      case "init":
        const initLog = onecLog(req.scope, "init");
        initLog.debug(`Starting a new exchange for session ${sessionId}`);
        const sessionDir = path.join(UPLOAD_DIR, sessionId!);
        try {
          await fs.rm(sessionDir, { recursive: true, force: true });
          initLog.debug(`Cleaned up session directory: ${sessionDir}`);
        } catch (error) {
          initLog.stdout.error(
            `Failed to clean up session directory ${sessionDir}: ${error}`
          );
        }
        await startExchangeRun(req.scope, sessionId!, "catalog");

        const zipSupported = resolved!.options.useZip ? "yes" : "no";
        const fileLimit = resolved!.options.chunkSize;
        return sendPlainTextResponse(
          res,
          200,
          `zip=${zipSupported}\nfile_limit=${fileLimit}`
        );

      case "import":
        const importSessionDir = path.join(UPLOAD_DIR, sessionId!);
        // 1C sends an `import` per file; the first one closes the run opened on `init`, so a
        // later one opens its own.
        if (!bindExchangeRun(req.scope, sessionId!)) {
          await startExchangeRun(req.scope, sessionId!, "catalog", "import");
        }
        markExchangeDirection(sessionId!, "import");
        const importLog = onecLog(req.scope, "import");
        importLog.debug(`Starting import for session ${sessionId}`);
        // The workflow running, for the journal when it fails.
        const importState: { workflow?: string } = {};
        try {
          await reportReceivedFiles(importLog, importSessionDir).catch((error) =>
            importLog.stdout.debug(`Could not list the received files: ${error}`)
          );
          let files = await fs.readdir(importSessionDir);

          for (const file of files) {
            if (path.extname(file).toLowerCase() === ".zip") {
              const zipFilePath = path.join(importSessionDir, file);
              importLog.debug(`Decompressing ${zipFilePath}`);
              await decompressAndExtract(zipFilePath, importSessionDir);
              await fs.unlink(zipFilePath);
            }
          }

          files = await fs.readdir(importSessionDir);

          const found = classifyExchangeFiles(importSessionDir, files);
          // 1C names the file of this call: `import*.xml` runs the catalog, `offers*.xml` the
          // offers. Otherwise both go through, the catalog first, then its offers.
          const only = workflowForFilename(filename);
          const ran = await importCatalogFiles(importLog, found, {
            import: async (input) => {
              const { result, errors } = await onecImportWorkflow(req.scope).run({
                input: { import: input },
                throwOnError: true,
              });
              if (errors?.length > 0) throw errors[0].error;
              return result;
            },
            offers: async (input) => {
              const { result, errors } = await onecOffersWorkflow(req.scope).run({
                input: { offers: input },
                throwOnError: true,
              });
              if (errors?.length > 0) throw errors[0].error;
              return result;
            },
          }, importState, only);
          if (!ran.imported && !ran.offers) {
            importLog.warn(
              `No import or offer files found to import for session ${sessionId}`
            );
          }

          importLog.debug(`Import step completed for session ${sessionId}`);
          // A catalog exchange ends here: 1C sends no `success` after it.
          await finishExchangeRun(req.scope, sessionId!);
          return sendPlainTextResponse(res, 200, "success");
        } catch (error: any) {
          const message = error?.message ?? String(error);
          await importLog.event(
            "exchange.step_failed",
            { error: message, workflow: importState.workflow },
            { level: "error", message: `Import failed for session ${sessionId}: ${message}` }
          );
          await finishExchangeRun(req.scope, sessionId!, "failed", {
            mode: "import",
            error: message,
          });
          return sendPlainTextResponse(res, 500, `failure\n${error?.message}`);
        }

      case "query":
        // 1C reads this answer as a failed exchange, so the run ends here.
        onecLog(req.scope, "query").warn(
          "Export to 1C (query) is not implemented, the exchange stops here."
        );
        await finishExchangeRun(req.scope, sessionId!, "failed", {
          mode: "query",
          error: "Export to 1C is not implemented",
        });
        return sendPlainTextResponse(
          res,
          200,
          `failure\nExport functionality (query mode) is not implemented yet.`
        );

      case "success":
        const successLog = onecLog(req.scope, "success");
        successLog.debug(
          `Exchange completed for session ${sessionId}. Cleaning up.`
        );
        const successSessionDir = path.join(UPLOAD_DIR, sessionId!);
        try {
          await fs.rm(successSessionDir, {
            recursive: true,
            force: true,
          });
          active1CSessions.delete(sessionId!);
          successLog.debug(
            `Cleaned up session directory and session data for ${sessionId}.`
          );
        } catch (error) {
          successLog.stdout.error(
            `Failed to clean up session directory ${successSessionDir}: ${error}`
          );
        }
        await finishExchangeRun(req.scope, sessionId!);
        return sendPlainTextResponse(res, 200, "success");

      default:
        return sendPlainTextResponse(
          res,
          400,
          "failure\nInvalid mode parameter for GET request"
        );
    }
  }

  return sendPlainTextResponse(res, 400, "failure\nInvalid type parameter");
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {

  const { type, mode, filename } = req.query as {
    type?: string;
    mode?: string;
    filename?: string;
  };

  const sessionId = getSessionId(req);
  if (!sessionId || !isAuthValid(req)) {
    onecLog(req.scope, "file").debug(
      "Authentication failed (1C session cookie missing or invalid)."
    );
    return sendPlainTextResponse(
      res,
      401,
      "failure\nAuthentication failed for file upload"
    );
  }

  if (type !== "catalog" || mode !== "file" || !filename) {
    return sendPlainTextResponse(
      res,
      400,
      "failure\nInvalid parameters for POST request"
    );
  }

  bindExchangeRun(req.scope, sessionId);
  const logger = onecLog(req.scope, "file");

  logger.debug(
    `Receiving chunk for file: ${filename} for session ${sessionId}`
  );

  const body = req.body as Buffer;
  if (!body || body.length === 0) {
    logger.debug(`No file content for ${filename}.`);
    return sendPlainTextResponse(
      res,
      400,
      `failure\nNo file content received for ${filename}.`
    );
  }

  await ensureUploadDir();
  const sessionDir = path.join(UPLOAD_DIR, sessionId);
  await fs.mkdir(sessionDir, { recursive: true });

  try {
    const filePath = path.join(sessionDir, filename);
    await fs.appendFile(filePath, body);
    logger.debug(`Saved chunk to ${filePath}`);
    return sendPlainTextResponse(res, 200, "success");
  } catch (error) {
    const errorMessage =
      error instanceof MedusaError
        ? error.message
        : error instanceof Error
        ? error.message
        : "Unknown file upload error";
    await logger.event(
      "exchange.step_failed",
      { error: errorMessage },
      { level: "error", message: `File upload error for ${filename}: ${errorMessage}` }
    );
    await finishExchangeRun(req.scope, sessionId, "failed", {
      mode: "file",
      error: errorMessage,
    });
    return sendPlainTextResponse(res, 500, `failure\n${errorMessage}`);
  }
}
