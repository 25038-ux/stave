import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// STAVE One stack: React island (orb-ui) compiles inside the vanilla Vite app.
export default defineConfig({
  plugins: [react()],
  build: { target: "es2022", chunkSizeWarningLimit: 5000 },
});
