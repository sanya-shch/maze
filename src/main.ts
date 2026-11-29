import "@fontsource/raleway/latin-900.css"; // self-hosted: no requests to third-party font servers
import "./styles/base.css";
import "./styles/home.css";
import "./styles/game.css";
import "./styles/editor.css";
import { App } from "./ui/app";

const root = document.getElementById("app");
if (!root) throw new Error("Missing #app element");

void new App(root).start();
