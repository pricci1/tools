import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./globals.css";
import Home from "./page";

createRoot(document.getElementById("root")!).render(<Home />);
