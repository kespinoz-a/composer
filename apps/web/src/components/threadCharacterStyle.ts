import * as Schema from "effect/Schema";
import glazed from "../assets/thread-characters.webp";
import paper from "../assets/thread-characters-paper.webp";
import neon from "../assets/thread-characters-neon.webp";
import quarry from "../assets/thread-characters-quarry.webp";
import marble from "../assets/thread-characters-marble.webp";
import { useLocalStorage } from "../hooks/useLocalStorage";

export const characterStyles = ["glazed", "paper", "neon", "quarry", "marble"] as const;
const characterStyle = Schema.Literals(characterStyles);
// Glazed, paper and neon share silhouettes. Quarry and marble keep their own saved assignments.
export const characterSheets = { glazed, paper, neon, quarry, marble };

export function useCharacterStyle() {
  return useLocalStorage("composer:character-style", "glazed", characterStyle);
}

export function useLegacyShapes() {
  return useLocalStorage("composer:legacy-shapes", false, Schema.Boolean);
}
