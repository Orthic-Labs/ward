// Travel mode, as the engine serves it (`vault.travel.*`, window-only). Collections are moved into a folder the person
// picks; sync stays off until they are back. This file names the calls and their shapes only.
import { engineCall } from "./engine";

export interface TravelStatus {
  /** True while any collection is away from this device. */
  away: boolean;
  /** The ids of the collections that are away. */
  collections: string[];
}

export interface TravelLeft {
  /** One entry per collection that left: its id and the file it was written to. */
  away: { collection: string; file: string }[];
  /** True when this device's sync state went to the folder with them. */
  sync_state: boolean;
}

export interface TravelReturned {
  /** The ids of the collections that came back. */
  returned: string[];
  /** The ids still away after this call. */
  away: string[];
}

export const travel = {
  status: () => engineCall<TravelStatus>("vault.travel.status"),
  /** `folder` must be a full path to a folder that exists. `collections` must not be empty. */
  leave: (folder: string, collections: string[]) => engineCall<TravelLeft>("vault.travel.leave", { folder, collections }),
  /** Brings back whatever the folder holds for this vault. */
  back: (folder: string) => engineCall<TravelReturned>("vault.travel.return", { folder }),
};
