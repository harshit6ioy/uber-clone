import Link from "next/link";

export default function Home() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-4xl font-bold">Go anywhere with RideX</h1>
      <p className="mx-auto mt-3 max-w-xl text-neutral-600">
        Locked upfront prices, live driver tracking and fair, evidence-based dispute handling.
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <Link href="/register?role=RIDER" className="btn">
          Ride with us
        </Link>
        <Link href="/register?role=DRIVER" className="btn-ghost">
          Drive with us
        </Link>
      </div>
    </div>
  );
}
