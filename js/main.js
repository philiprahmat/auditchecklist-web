/**
 * Entry point aplikasi AuditChecklist.
 */

import { AuditApp } from "./ui/app.js";

function bootstrap() {
  const app = new AuditApp();
  app.init();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
} else {
  bootstrap();
}
