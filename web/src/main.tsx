import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { enter } from "./access";
import { openLinksInEditor } from "./editor";
import { Locked } from "./Locked";
import { applyTheme } from "./theme";
import "./styles/index.css";

applyTheme();
openLinksInEditor();
const root = createRoot(document.getElementById("root")!);
enter().then((allowed) => root.render(<StrictMode>{allowed ? <App /> : <Locked />}</StrictMode>));
