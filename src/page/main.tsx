/**
 * Puts the page on screen.
 * @module
 */
import { createRoot } from "react-dom/client";
import "@excalidraw/excalidraw/index.css";
import { App } from "./App.tsx";
import "./style.css";

createRoot(document.getElementById("root")!).render(<App />);
