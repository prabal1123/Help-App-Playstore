import { useEffect, useRef } from "react";
import { Camera } from "expo-camera";
import { supabase } from "@/supabase/supabase";

/** An error whose message is safe and friendly to show on screen. */
export class LinkError extends Error {}

export type LinkResult =
  | { kind: "connected"; name?: string | null }
  | { kind: "already"; name?: string | null }
  | { kind: "requested"; email: string }
  | { kind: "already_requested"; email: string };

const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

async function requireUser() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new LinkError("Your session has ended. Please log in again.");
  return user;
}

/** New QR: { type, code } (24 hours). Old QR: { type, guardian_id }. */
export function parseGuardianQr(raw: string): { code: string } | { guardianId: string } {
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new LinkError("This is not a Guardian QR code.");
  }
  if (parsed?.type === "guardian_link") {
    if (typeof parsed.code === "string" && parsed.code) return { code: parsed.code };
    if (typeof parsed.guardian_id === "string" && parsed.guardian_id) return { guardianId: parsed.guardian_id };
  }
  throw new LinkError("This is not a Guardian QR code.");
}

async function redeemCode(code: string): Promise<LinkResult> {
  const { data, error } = await supabase
    .rpc("help_app_redeem_qr", { p_code: code })
    .maybeSingle<{ guardian_name: string | null; already: boolean }>();
  if (error) {
    if (error.message.includes("qr_expired")) {
      throw new LinkError("This QR code has expired. Ask your Guardian for a new one.");
    }
    if (error.message.includes("own_qr")) {
      throw new LinkError("This is your own QR code. Ask your Guardian to show theirs.");
    }
    console.error("redeemCode error:", error);
    throw new LinkError("Could not connect. Please try again.");
  }
  return { kind: data?.already ? "already" : "connected", name: data?.guardian_name };
}

/** Read a QR code out of a picture from the gallery. Returns the raw QR text. */
export async function readQrFromImage(uri: string): Promise<string> {
  let results: { data: string }[] = [];
  try {
    results = await Camera.scanFromURLAsync(uri, ["qr"]);
  } catch {
    results = [];
  }
  const data = results[0]?.data;
  if (!data) {
    throw new LinkError(
      "We could not find a QR code in that picture. Choose the saved QR picture, or scan with the camera."
    );
  }
  return data;
}

/** The person scanned a Guardian's QR: connect straight away (scanning = consent). */
export async function connectViaQr(raw: string): Promise<LinkResult> {
  const qr = parseGuardianQr(raw);
  const user = await requireUser();
  if ("code" in qr) return redeemCode(qr.code);
  const guardianId = qr.guardianId;

  if (guardianId === user.id) {
    throw new LinkError("This is your own QR code. Ask your Guardian to show theirs.");
  }

  // Best effort only: if privacy rules hide the profile we still allow the link.
  const { data: g } = await supabase
    .rpc("help_app_guardian_card", { p_id: guardianId })
    .maybeSingle<{ role: string | null; name: string }>();
  if (g && g.role !== "guardian") {
    throw new LinkError("This QR code does not belong to a Guardian.");
  }

  const { data: existing, error: findError } = await supabase
    .from("help_app_guardian_links")
    .select("id, status")
    .eq("guardian_id", guardianId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (findError) throw new LinkError("Could not connect. Please try again.");

  if (existing) {
    if (existing.status === "approved") return { kind: "already", name: g?.name };
    const { error } = await supabase
      .from("help_app_guardian_links")
      .update({ status: "approved" })
      .eq("id", existing.id);
    if (error) throw new LinkError("Could not connect. Please try again.");
    return { kind: "connected", name: g?.name };
  }

  const { error: insertError } = await supabase
    .from("help_app_guardian_links")
    .insert({ guardian_id: guardianId, user_id: user.id, status: "approved" });

  if (insertError) {
    if (insertError.code === "23505") return { kind: "already", name: g?.name };
    console.error("connectViaQr insert error:", insertError);
    throw new LinkError("Could not connect. Please try again.");
  }
  return { kind: "connected", name: g?.name };
}

/**
 * The person typed their Guardian's email: send a connection request that
 * the Guardian must approve. (needs the requested_by column, see the .sql file)
 */
export async function requestViaEmail(rawEmail: string): Promise<LinkResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!email) throw new LinkError("Please type your Guardian's email.");
  if (!isValidEmail(email) || email.length > 254) {
    throw new LinkError("That email does not look right. Please check it.");
  }

  const user = await requireUser();
  if (user.email?.toLowerCase() === email) {
    throw new LinkError("That is your own email. Type your Guardian's email.");
  }

  const { data: matches, error: lookupError } = await supabase
    .rpc("help_app_find_by_email", { p_email: escapeLike(email) });
  if (lookupError) throw new LinkError("Could not look up that email. Please try again.");

  const guardian = matches?.[0];
  if (!guardian) {
    throw new LinkError(
      "No account found with that email. Ask your Guardian to sign up as a Guardian first, then try again."
    );
  }
  if (guardian.role !== "guardian") {
    throw new LinkError("That email belongs to a User account, not a Guardian.");
  }

  const { data: existing, error: findError } = await supabase
    .from("help_app_guardian_links")
    .select("id, status, requested_by")
    .eq("guardian_id", guardian.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (findError) throw new LinkError("Could not send the request. Please try again.");

  if (existing) {
    if (existing.status === "approved") return { kind: "already", name: guardian.name };

    if (existing.status === "pending") {
      if (existing.requested_by === user.id) return { kind: "already_requested", email };
      // The Guardian already invited this person: accepting is the answer.
      const { error } = await supabase
        .from("help_app_guardian_links")
        .update({ status: "approved" })
        .eq("id", existing.id);
      if (error) throw new LinkError("Could not connect. Please try again.");
      return { kind: "connected", name: guardian.name };
    }

    // rejected earlier: send a fresh request
    const { error } = await supabase
      .from("help_app_guardian_links")
      .update({ status: "pending", requested_by: user.id })
      .eq("id", existing.id);
    if (error) throw new LinkError("Could not send the request. Please try again.");
    return { kind: "requested", email };
  }

  const { error: insertError } = await supabase.from("help_app_guardian_links").insert({
    guardian_id: guardian.id,
    user_id: user.id,
    status: "pending",
    requested_by: user.id,
  });
  if (insertError) {
    if (insertError.code === "23505") return { kind: "already_requested", email };
    console.error("requestViaEmail insert error:", insertError);
    throw new LinkError("Could not send the request. Please try again.");
  }
  return { kind: "requested", email };
}

/**
 * Calls onEvent whenever a link row for this person changes (realtime),
 * and every 8 seconds as a fallback if realtime is down.
 */
export function useLinkWatcher(role: "user" | "guardian", onEvent: () => void) {
  const cb = useRef(onEvent);
  cb.current = onEvent;

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !active) return;
      const column = role === "guardian" ? "guardian_id" : "user_id";
      channel = supabase
        .channel(`link-watch-${role}-${user.id}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "help_app_guardian_links", filter: `${column}=eq.${user.id}` },
          () => cb.current()
        )
        .subscribe();
    })();

    const interval = setInterval(() => cb.current(), 8000);

    return () => {
      active = false;
      clearInterval(interval);
      if (channel) supabase.removeChannel(channel);
    };
  }, [role]);
}
