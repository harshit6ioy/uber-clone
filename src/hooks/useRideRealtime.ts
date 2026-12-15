"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { rideKey, type RideView } from "@/hooks/useRide";
import { useSocket, useSocketEvent } from "@/hooks/useSocket";
import type { ServerEvents } from "@/lib/socket-events";

/**
 * Live updates for one ride: joins the ride room and pushes socket events into
 * the TanStack Query cache. REST polling (useRide) keeps running as a safety net.
 */
export function useRideRealtime(rideId: string, joinRoom: boolean) {
  const queryClient = useQueryClient();
  const { socket, connected } = useSocket();

  // Join (and re-join after reconnects, which drop rooms).
  useEffect(() => {
    if (!socket || !connected || !joinRoom) return;
    socket.emit("ride:join", { rideId });
    return () => {
      socket.emit("ride:leave", { rideId });
    };
  }, [socket, connected, joinRoom, rideId]);

  const refresh = useCallback(
    (p: { rideId: string }) => {
      if (p.rideId === rideId) void queryClient.invalidateQueries({ queryKey: rideKey(rideId) });
    },
    [queryClient, rideId],
  );
  useSocketEvent<ServerEvents["ride:status"]>("ride:status", refresh);
  useSocketEvent<ServerEvents["ride:accepted"]>("ride:accepted", refresh);

  const onLocation = useCallback(
    (p: ServerEvents["driver:location"]) => {
      if (p.rideId !== rideId) return;
      queryClient.setQueryData<RideView>(rideKey(rideId), (old) =>
        old?.driver ? { ...old, driver: { ...old.driver, lat: p.lat, lng: p.lng } } : old,
      );
    },
    [queryClient, rideId],
  );
  useSocketEvent("driver:location", onLocation);

  // The rider's position while waiting for pickup (the driver's map shows it).
  const onRiderLocation = useCallback(
    (p: ServerEvents["rider:location"]) => {
      if (p.rideId !== rideId) return;
      queryClient.setQueryData<RideView>(rideKey(rideId), (old) =>
        old
          ? { ...old, rider: { ...old.rider, location: { lat: p.lat, lng: p.lng, at: p.at } } }
          : old,
      );
    },
    [queryClient, rideId],
  );
  useSocketEvent("rider:location", onRiderLocation);

  return { live: connected };
}
