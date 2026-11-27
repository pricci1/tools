import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./globals.css";
import Home from "./page";

const root = createRoot(document.getElementById("root")!);
root.render(<Home />);

if (import.meta.env.PROD && window.top === window.self && "serviceWorker" in navigator) {
  function showOfflineReady() {
    if (navigator.serviceWorker.controller) root.render(<Home offlineReady />);
  }
  navigator.serviceWorker.addEventListener("controllerchange", showOfflineReady);
  showOfflineReady();
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Pocket Receipt could not enable offline launch.", error);
  });
}
