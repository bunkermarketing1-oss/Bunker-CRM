import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** GET /api/health — público y sin datos: solo dice que la app responde y cuándo se construyó la versión en línea. */
export async function GET() {
  return NextResponse.json({ ok: true, builtAt: process.env.BUILD_TIME ?? null });
}
