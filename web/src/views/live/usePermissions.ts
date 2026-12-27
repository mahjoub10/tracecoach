import type { RunState } from "../../../../src/shared/types";
import { api } from "../../api";
import { useStored } from "../../hooks";

/** Whether Claude acts without asking: for the next requests, and at once for the one in progress. */
export function usePermissions(current: string | null, run: RunState | null) {
  const [kept, setKept] = useStored<"ask" | "auto">("permissions", "ask");
  // While Claude works, the switch shows what it is really allowed to do.
  const steered = run?.running && run.mode !== "read" ? run : null;
  return {
    auto: (steered ? steered.mode : kept) === "auto",
    setAuto: async (on: boolean) => {
      const mode = on ? "auto" : "ask";
      if (steered && current) await api.mode(current, mode);
      setKept(mode);
    },
  };
}
