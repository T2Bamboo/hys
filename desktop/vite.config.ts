import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5290,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
})
