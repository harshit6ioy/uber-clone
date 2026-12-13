// Prisma's generated client is CommonJS, but our services are ES modules ("type": "module").
// This marks the generated folder as CommonJS so Node loads it correctly. Usage: node ensure-cjs.js <service-dir>
import fs from "fs";
import path from "path";

const dir = path.join(process.argv[2] ?? ".", "generated", "client");
const file = path.join(dir, "package.json");
const pkg = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { name: "prisma-client" };
fs.writeFileSync(file, JSON.stringify({ ...pkg, type: "commonjs" }, null, 2));
console.log(`marked ${dir} as commonjs`);
