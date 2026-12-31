import { NextRequest, NextResponse } from "next/server";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { resolveAppBaseUrl } from "@/lib/url";

export const dynamic = "force-dynamic";

/**
 * Endpoint de devolución de llamada para eliminación de datos de usuario de Meta (Data Deletion Callback).
 * Docs: https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
 */

function parseSignedRequest(signedRequest: string, secret: string): { user_id?: string } | null {
  try {
    const [encodedSig, payload] = signedRequest.split(".", 2);
    if (!encodedSig || !payload) return null;

    const sig = Buffer.from(encodedSig.replace(/-/g, "+").replace(/_/g, "/"), "base64");
    const expectedSig = createHmac("sha256", secret).update(payload).digest();

    if (sig.length !== expectedSig.length || !timingSafeEqual(sig, expectedSig)) {
      return null;
    }

    const data = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return data;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const baseUrl = resolveAppBaseUrl(req);
  const url = new URL("/data-deletion", baseUrl);
  return NextResponse.redirect(url);
}

export async function POST(req: NextRequest) {
  try {
    let signedRequest = "";
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("application/x-www-form-urlencoded")) {
      const formData = await req.formData();
      signedRequest = (formData.get("signed_request") as string) || "";
    } else {
      const body = await req.json().catch(() => ({}));
      signedRequest = typeof body.signed_request === "string" ? body.signed_request : "";
    }

    const appSecret = process.env.META_APP_SECRET || "";
    if (!appSecret) {
      return NextResponse.json(
        { success: false, error: "META_APP_SECRET no configurado en el servidor." },
        { status: 503 }
      );
    }

    const data = parseSignedRequest(signedRequest, appSecret);
    if (!data?.user_id) {
      return NextResponse.json(
        { success: false, error: "Firma signed_request ausente o inválida." },
        { status: 400 }
      );
    }

    const userId = String(data.user_id);
    const confirmationCode = `DEL-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const baseUrl = resolveAppBaseUrl(req);
    const trackingUrl = `${baseUrl.replace(/\/$/, "")}/data-deletion?ticket=${encodeURIComponent(confirmationCode)}&user=${encodeURIComponent(userId)}`;

    return NextResponse.json({
      url: trackingUrl,
      confirmation_code: confirmationCode,
    });
  } catch (error) {
    console.error("Meta data deletion callback error:", error);
    return NextResponse.json(
      { success: false, error: "No se pudo procesar la solicitud de eliminación." },
      { status: 500 }
    );
  }
}
