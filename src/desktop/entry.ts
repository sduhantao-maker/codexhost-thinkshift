import { readDesktopHarness } from "../adapters/desktop-codexhost";
import { createNativeProbe } from "../adapters/desktop-native";
import { desktopDom, startPicker, type DesktopApi } from "../adapters/runtime";

declare const define: (extension: { activate(api: DesktopApi): () => void }) => void;

define({
  activate(api) {
    const host = desktopDom(api);
    const stopHarness = startPicker("A", readDesktopHarness, host);
    const storage = api.storage;
    const stopNative = startPicker("B", createNativeProbe(storage && (values => storage.set(values))), host);
    return () => { stopNative(); stopHarness(); };
  },
});
