import { render } from "preact";
import { App } from "./App.tsx";
import "./styles.css";
import "./print.css";

const root = document.getElementById("app");
if (!root) {
  throw new Error("index.html has no #app");
}
render(<App />, root);
