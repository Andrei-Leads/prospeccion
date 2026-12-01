import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev` bloquea sus scripts si abres la app desde otra dirección que no
  // sea localhost (p. ej. el móvil o el portátil por la IP de casa): la página
  // se ve pero ningún botón responde. Aquí van las IPs permitidas.
  allowedDevOrigins: ["192.168.0.14", "192.168.0.*"],
};

export default nextConfig;
