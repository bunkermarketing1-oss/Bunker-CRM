import { NextRequest, NextResponse } from "next/server";
import { publicBookingSchema } from "@/lib/validations/appointments";
import {
  getPublicBookingClientInfo,
  createPublicBooking,
} from "@/services/appointments.service";
import { publicErrorMessage } from "@/lib/public-error";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const BOOKING_READ_WINDOW_MS = 60 * 1000;
const BOOKING_READ_MAX_PER_IP = 60;
const BOOKING_WRITE_WINDOW_MS = 15 * 60 * 1000;
const BOOKING_WRITE_MAX_PER_IP = 10;

export async function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  try {
    const rl = consumeRateLimit(
      `public:booking:get:${getClientIp(req.headers)}`,
      BOOKING_READ_MAX_PER_IP,
      BOOKING_READ_WINDOW_MS
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Demasiadas consultas seguidas. Espera un momento." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const info = await getPublicBookingClientInfo(params.slug, new URL(req.url).searchParams.get("asesor"));
    if (!info) {
      return NextResponse.json(
        { success: false, error: "Página de citas no disponible o no encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, client: info });
  } catch (error) {
    console.error(`GET /api/public/booking/${params.slug} error:`, error);
    return NextResponse.json(
      { success: false, error: "Error al consultar disponibilidad." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  try {
    const rl = consumeRateLimit(
      `public:booking:post:${getClientIp(req.headers)}`,
      BOOKING_WRITE_MAX_PER_IP,
      BOOKING_WRITE_WINDOW_MS
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Has realizado demasiadas reservas en poco tiempo. Espera unos minutos." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = publicBookingSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Datos incompletos o inválidos.",
        },
        { status: 400 }
      );
    }

    const appointment = await createPublicBooking(params.slug, parsed.data);

    return NextResponse.json({ success: true, appointment }, { status: 201 });
  } catch (error) {
    const message = publicErrorMessage(error, "Error al procesar la reserva.");
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
