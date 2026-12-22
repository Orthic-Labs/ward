// Native file, folder and save pickers. Each answers a full path, or `undefined` when the person cancels. The engine
// reads or writes the path itself, so no file content passes through this window.
import { pickSavePath } from "@rightkit/tauri/dialog";
import { invoke } from "./host";

/** Extensions are letters and digits, without the dot. */
export interface FileFilter { name: string; extensions: string[] }
export interface OpenOptions { title?: string; filters?: FileFilter[] }
export interface SaveOptions extends OpenOptions { defaultPath?: string }

export async function pickFile({ title, filters }: OpenOptions = {}): Promise<string | undefined> {
  const pairs = filters?.map((f) => [f.name, f.extensions]);
  return (await invoke<string | null>("rk_shell_pick_file", { options: { title, filters: pairs } })) ?? undefined;
}

export async function pickFolder(options: { title?: string; directory?: string } = {}): Promise<string | undefined> {
  return (await invoke<string | null>("rk_shell_pick_folder", { options })) ?? undefined;
}

export async function pickSave(options: SaveOptions = {}): Promise<string | undefined> {
  return (await pickSavePath({ ...options })) ?? undefined;
}
