import { useEffect, useState } from "react";
import { supabase } from "@/supabase/supabase";

/** Guardian's QR code, valid for 24 hours. Re-checked every 30 seconds. */
export function useGuardianQr() {
  const [qr, setQr] = useState<{ code: string; expires_at: string } | null>(null);
  const [qrError, setQrError] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error } = await supabase
        .rpc("help_app_get_qr_code")
        .maybeSingle<{ code: string; expires_at: string }>();
      if (!active) return;
      if (error || !data) {
        console.error("useGuardianQr error:", error?.message);
        setQr((old) => (old && new Date(old.expires_at).getTime() > Date.now() ? old : null));
        setQrError(true);
        return;
      }
      setQr(data);
      setQrError(false);
    };
    load();
    const timer = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return {
    qrData: qr ? JSON.stringify({ type: "guardian_link", code: qr.code }) : null,
    validUntil: qr
      ? new Date(qr.expires_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
      : null,
    qrError: qrError && !qr,
  };
}
