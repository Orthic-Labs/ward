// Native file, folder and save pickers. Each answers a full path, or `undefined` when the person cancels. The engine
// reads or writes the path itself, so no file content passes through this window.
import { pickSavePath } from "@rightkit/tauri/dialog";
import type { PickFileOptions, PickFolderOptions } from "@rightkit/tauri-shell";
import { shell } from "./shell";

export interface SaveOptions extends Pick<PickFileOptions, "title" | "filters"> { defaultPath?: string }

/** The shell's pickers. A plain browser preview has no shell, and says so. */
const dialogs = () => {
  if (!shell) throw new Error("the file picker needs the Tauri shell");
  return shell.dialogs;
};

export const pickFile = async (options?: PickFileOptions): Promise<string | undefined> => dialogs().pickFile(options);

export const pickFolder = async (options?: PickFolderOptions): Promise<string | undefined> => dialogs().pickFolder(options);

export async function pickSave(options: SaveOptions = {}): Promise<string | undefined> {
  return (await pickSavePath({ ...options })) ?? undefined;
}
