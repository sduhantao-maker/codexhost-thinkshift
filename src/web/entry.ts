import { createWebProbe } from "../adapters/web-dsh";
import { startPicker, webDom, type WebApi } from "../adapters/runtime";

export function activate(api: WebApi) {
  return startPicker("C", createWebProbe(), webDom(api));
}
