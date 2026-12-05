import {
  loadExotelMissedCallConfig,
  verifyExotelPassthruSecret,
} from "@/lib/server/exotel/exotel-config";
import { logExotelMissedCall } from "@/lib/server/exotel/exotel-log";
import { parseExotelPassthruGetRequest } from "@/lib/server/exotel/exotel-passthru";
import { processExotelMissedCallDurable } from "@/lib/server/exotel/exotel-missed-call-service";

const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

export type ExotelMissedCallHttpResult = {
  status: number;
  body: string;
  headers: Record<string, string>;
};

export async function handleExotelMissedCallGet(
  requestUrl: string
): Promise<ExotelMissedCallHttpResult> {
  const config = loadExotelMissedCallConfig();
  if (!config) {
    logExotelMissedCall("processing_failure", { reason: "misconfigured" });
    return { status: 503, body: "", headers: NO_STORE };
  }
  if (!config.enabled) {
    logExotelMissedCall("integration_disabled");
    return { status: 404, body: "", headers: NO_STORE };
  }

  const url = new URL(requestUrl);
  const providedSecret =
    url.searchParams.get("key") ?? url.searchParams.get("secret");
  if (!verifyExotelPassthruSecret(providedSecret, config.secret)) {
    logExotelMissedCall("unauthorized");
    return { status: 403, body: "", headers: NO_STORE };
  }

  for (const key of ["key", "secret"]) {
    url.searchParams.delete(key);
  }

  const parsed = parseExotelPassthruGetRequest(
    url.searchParams,
    config.ivrNumbers
  );
  if (!parsed.ok) {
    logExotelMissedCall("invalid_callback", { reason: parsed.reason });
    return { status: 400, body: "", headers: NO_STORE };
  }

  logExotelMissedCall("callback_received", { callSid: parsed.value.callSid });

  try {
    const outcome = await processExotelMissedCallDurable(parsed.value);
    switch (outcome) {
      case "duplicate_callback":
        logExotelMissedCall("duplicate_callback", {
          callSid: parsed.value.callSid,
        });
        break;
      case "lead_created":
        logExotelMissedCall("lead_created", { callSid: parsed.value.callSid });
        break;
      case "lead_reused":
        logExotelMissedCall("lead_reused", { callSid: parsed.value.callSid });
        break;
      case "lead_preserved_other_source":
        logExotelMissedCall("lead_preserved_other_source", {
          callSid: parsed.value.callSid,
        });
        break;
      case "student_already_registered":
        logExotelMissedCall("student_already_registered", {
          callSid: parsed.value.callSid,
        });
        break;
      default:
        break;
    }
    return { status: 200, body: "", headers: NO_STORE };
  } catch {
    return { status: 503, body: "", headers: NO_STORE };
  }
}