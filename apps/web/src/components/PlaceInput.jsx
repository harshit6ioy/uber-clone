"use client";
import { useEffect, useRef } from "react";
import { APIProvider, useMapsLibrary } from "@vis.gl/react-google-maps";

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

function Inner({ placeholder, onSelect }) {
  const ref = useRef(null);
  const places = useMapsLibrary("places");
  useEffect(() => {
    if (!places || !ref.current) return;
    const ac = new places.Autocomplete(ref.current, { fields: ["geometry", "formatted_address", "name"] });
    const l = ac.addListener("place_changed", () => {
      const p = ac.getPlace();
      if (!p.geometry?.location) return;
      onSelect({
        lat: p.geometry.location.lat(),
        lng: p.geometry.location.lng(),
        address: p.formatted_address ?? p.name ?? "",
      });
    });
    return () => l.remove();
  }, [places, onSelect]);
  return <input ref={ref} className="input" placeholder={placeholder} />;
}

export default function PlaceInput(props) {
  if (!KEY) return <input className="input" disabled placeholder="Google Maps key missing" />;
  return (
    <APIProvider apiKey={KEY} libraries={["places"]}>
      <Inner {...props} />
    </APIProvider>
  );
}
