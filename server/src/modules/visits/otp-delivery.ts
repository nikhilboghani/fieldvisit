import { config } from "../../config.js";
import { HttpError } from "../../http.js";

export async function deliverCustomerOtp(phone: string | undefined, code: string): Promise<"manual" | "sms"> {
  const provider = config.smsProvider?.trim().toLowerCase();
  if (!provider) return "manual";
  if (provider !== "twilio" || !config.twilioAccountSid || !config.twilioAuthToken || !config.twilioFromNumber)
    throw new HttpError(503, "SMS delivery is configured but incomplete. Contact the workspace administrator.");
  if (!phone) throw new HttpError(422, "Add the customer phone number before sending a verification code.");
  const body = new URLSearchParams({
    To: phone,
    From: config.twilioFromNumber,
    Body: `Your FieldVisit customer verification code is ${code}. It expires in 10 minutes.`,
  });
  const authorization = Buffer.from(`${config.twilioAccountSid}:${config.twilioAuthToken}`).toString("base64");
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.twilioAccountSid)}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${authorization}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new HttpError(503, "SMS delivery failed. Try again or use the manual customer handoff.");
  return "sms";
}
