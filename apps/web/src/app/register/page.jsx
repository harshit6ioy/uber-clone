"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function Form() {
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState(params.get("role") === "DRIVER" ? "DRIVER" : "RIDER");
  const [f, setF] = useState({ name: "", email: "", password: "", vehicleType: "CAR", vehicleNo: "", vehicleName: "" });
  const [error, setError] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    setError("");
    const body = { name: f.name, email: f.email, password: f.password, role };
    if (role === "DRIVER")
      Object.assign(body, { vehicleType: f.vehicleType, vehicleNo: f.vehicleNo, vehicleName: f.vehicleName });
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!json.success) return setError(json.error);
    router.push("/login");
  }
  return (
    <form onSubmit={submit} className="card mx-auto mt-10 max-w-sm space-y-3">
      <h1 className="text-xl font-semibold">Create account</h1>
      <select className="input" value={role} onChange={(e) => setRole(e.target.value)}>
        <option value="RIDER">I want to ride</option>
        <option value="DRIVER">I want to drive</option>
      </select>
      <input className="input" placeholder="Full name" value={f.name} onChange={set("name")} required />
      <input className="input" type="email" placeholder="Email" value={f.email} onChange={set("email")} required />
      <input
        className="input"
        type="password"
        placeholder="Password (min 8)"
        value={f.password}
        onChange={set("password")}
        required
        minLength={8}
      />
      {role === "DRIVER" && (
        <>
          <select className="input" value={f.vehicleType} onChange={set("vehicleType")}>
            <option value="BIKE">Bike</option>
            <option value="AUTO">Auto</option>
            <option value="CAR">Car</option>
          </select>
          <input
            className="input"
            placeholder="Vehicle name (e.g. Swift Dzire)"
            value={f.vehicleName}
            onChange={set("vehicleName")}
            required
          />
          <input
            className="input"
            placeholder="Vehicle number"
            value={f.vehicleNo}
            onChange={set("vehicleNo")}
            required
          />
          <p className="text-xs text-neutral-500">Drivers must be approved by an admin before going online.</p>
        </>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn w-full">Sign up</button>
    </form>
  );
}

export default function Register() {
  return (
    <Suspense>
      <Form />
    </Suspense>
  );
}
