import { NextRequest, NextResponse } from "next/server";
import { bookingFilter, bookingUpdate } from "@/lib/bookings";
import { bookedSeats, bookingMenu, changeBooking, listBookings } from "@/lib/server/bookings";
import { assertOrigin, errorResponse, jsonBody, noStore, requireUser } from "@/lib/server/http";

export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  try {
    const { uid } = await requireUser(req);
    const params = req.nextUrl.searchParams;
    if (params.get("view") === "seats")
      return NextResponse.json(await bookedSeats(uid), { headers: noStore });
    const data =
      params.get("view") === "menu"
        ? await bookingMenu(uid)
        : await listBookings(uid, bookingFilter.parse(Object.fromEntries(params)));
    return NextResponse.json(data, { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    assertOrigin(req);
    const { uid } = await requireUser(req);
    const data = bookingUpdate.parse(await jsonBody(req));
    return NextResponse.json(await changeBooking(uid, data), { headers: noStore });
  } catch (error) {
    return errorResponse(error);
  }
}
