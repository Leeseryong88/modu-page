import { z } from "zod";
import type { BookingDate, SeatCounts } from "./booking-details";
import { inquiryInputSchema } from "./inquiries";

export const bookingLabels = { pending: "확인 대기", confirmed: "확정", cancelled: "취소" } as const;
const status = z.enum(["pending", "confirmed", "cancelled"]);
export type BookingStatus = keyof typeof bookingLabels;
export const bookingInput = z
  .object({
    requestId: z.uuidv4(),
    eventId: z.uuid(),
    choice: z.object({ date: z.iso.date(), start: z.iso.time({ precision: -1 }).optional(), until: z.iso.date().optional() }).strict().optional(),
    eventKey: z.string().min(1).max(4000),
    name: inquiryInputSchema.shape.name,
    phone: inquiryInputSchema.shape.phone,
    people: z.number().int().min(1, "예약 인원을 입력해 주세요.").max(999, "예약 인원을 확인해 주세요."),
    message: z.string().trim().max(500),
    consent: z.literal(true, "예약 처리를 위한 개인정보 제공에 동의해 주세요."),
    website: z.string().max(0),
  })
  .strict();
export type BookingInput = z.infer<typeof bookingInput>;
const identity = { id: z.uuidv4(), revision: z.number().int().positive() };
export const bookingUpdate = z.discriminatedUnion("action", [
  z.object({ ...identity, action: z.literal("update"), status, note: z.string().trim().max(1000) }).strict(),
  z.object({ ...identity, action: z.literal("delete") }).strict(),
]);
export type BookingChange = z.infer<typeof bookingUpdate>;
export const bookingFilter = z
  .object({
    status: status.optional(),
    eventId: z.uuid().optional(),
    cursor: z.string().max(200).optional(),
  })
  .strict()
  .refine((v) => !(v.status && v.eventId));
export type BookingFilter = z.infer<typeof bookingFilter>;
export type Booking = Pick<BookingInput, "name" | "phone" | "people" | "message"> & {
  id: string;
  event: BookingDate;
  status: BookingStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
};
export type BookingStats = Record<BookingStatus, number>;
export type BookingPage = {
  items: Booking[];
  cursor: string | null;
  stats: BookingStats;
  seats: SeatCounts;
};
export type BookingMenu = { enabled: boolean; pending: number };
