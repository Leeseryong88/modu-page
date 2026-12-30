import { NextRequest, NextResponse } from "next/server";
import { bookingInput } from "@/lib/bookings";
import { getAvailability, submitBooking } from "@/lib/server/bookings";
import { assertVisitorOrigin, errorResponse, jsonBody, noStore } from "@/lib/server/http";

export const runtime = "nodejs";
type Context = { params: Promise<{ slug: string }> };

export async function GET(_req: NextRequest, context: Context) {
  try {
    const { slug } = await context.params;
    return NextResponse.json(await getAvailability(slug), { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest, context: Context) {
  try {
    const { slug } = await context.params;
    assertVisitorOrigin(req, slug);
    const data = bookingInput.parse(await jsonBody(req));
    return NextResponse.json(await submitBooking(slug, data), { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
