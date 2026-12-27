import { useState } from "react";
import { useNarrow, useStored } from "../../hooks";

/**
 * The panel of details. Beside the graph, the choice is kept. Over it, when the page is narrow, the panel only opens on demand.
 */
export function useAside() {
  const narrow = useNarrow();
  const [side, setSide] = useStored<"open" | "closed">("side", "open");
  const [drawer, setDrawer] = useState(false);
  return {
    aside: narrow ? drawer : side === "open",
    showAside: (show: boolean) => (narrow ? setDrawer(show) : setSide(show ? "open" : "closed")),
    closeDrawer: () => setDrawer(false),
  };
}
