// Native file, folder and save pickers (@rightkit/tauri-shell). Each answers a full path, or `undefined` when the person
// cancels. The engine reads or writes the path itself, so no file content passes through this window.
import { shellPickers } from "@rightkit/tauri-shell";
import { shell } from "./shell";

export const { pickFile, pickFolder, pickSave } = shellPickers(shell);
