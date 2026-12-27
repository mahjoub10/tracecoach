/** Folder of the built files (status line, web page): next to the program, or plugin/dist when run from the sources. */
import { fileURLToPath } from "node:url";
import { dirname, exists, join } from "./files.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

export const BUNDLE = [HERE, join(HERE, "..", "..", "plugin", "dist")].find((folder) => exists(join(folder, "statusline.mjs"))) ?? HERE;
