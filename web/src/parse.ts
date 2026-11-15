import { Fault, type Sheet } from "./wire.ts";

export function record(x: unknown): Sheet | Fault {
  if (typeof x !== "object" || x === null) {
    return new Fault(400, "record: not an object");
  }
  if (!("v" in x) || x.v !== 1) {
    return new Fault(400, "record: v must be 1");
  }
  if (!("name" in x) || typeof x.name !== "string") {
    return new Fault(400, "record: name must be a string");
  }
  if (!("text" in x) || typeof x.text !== "string") {
    return new Fault(400, "record: text must be a string");
  }
  if ("images" in x && x.images !== undefined && x.images !== true) {
    return new Fault(400, "record: images must be true or absent");
  }
  const doc: Sheet = { v: 1, name: x.name, text: x.text };
  return "images" in x && x.images === true ? { ...doc, images: true } : doc;
}
