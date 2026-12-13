"use client";
import { useEffect, useRef } from "react";
import { APIProvider, useMapsLibrary } from "@vis.gl/react-google-maps";

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";
export type Place = { lat: number; lng: number; address: string };

function Inner({ placeholder, onSelect }: { placeholder: string; onSelect: (p: Place) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const places = useMapsLibrary("places");
  useEffect(() => {
    if (!places || !ref.current) return;
    const ac = new places.Autocomplete(ref.current, { fields: ["geometry", "formatted_address", "name"] });
    const l = ac.addListener("place_changed", () => {
      const p = ac.getPlace();
      if (!p.geometry?.location) return;
      onSelect({ lat: p.geometry.location.lat(), lng: p.geometry.location.lng(), address: p.formatted_address ?? p.name ?? "" });
    });
    return () => l.remove();
  }, [places, onSelect]);
  return <input ref={ref} className="input" placeholder={placeholder} />;
}

export default function PlaceInput(props: { placeholder: string; onSelect: (p: Place) => void }) {
  if (!KEY) return <input className="input" disabled placeholder="Google Maps key missing" />;
  return <APIProvider apiKey={KEY} libraries={["places"]}><Inner {...props} /></APIProvider>;
}
