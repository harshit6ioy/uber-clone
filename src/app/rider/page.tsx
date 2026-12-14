import type { Metadata } from "next";
import { BookRide } from "@/components/ride/BookRide";

export const metadata: Metadata = { title: "Book a ride · RideX" };

export default function RiderHome() {
  return <BookRide />;
}
