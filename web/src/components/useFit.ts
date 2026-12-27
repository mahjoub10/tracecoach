import { useReactFlow } from "@xyflow/react";
import { useCallback, useEffect, useRef, useState } from "react";

/** The top leaves room for the buttons of the frame. */
const PADDING = { top: "52px", x: "4%", bottom: "4%" } as const;

/**
 * Fits the view when `shape` or the size changes, until the reader moves it (`hold`). `release` starts again at the next change,
 * and `fit` right now. `target`, a card looked for, is shown closely instead; then the view stays there. `box` goes on ReactFlow.
 */
export function useFit(shape: string, target: string | null) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const aim = useRef(target);
  const [size, setSize] = useState("");
  const { fitView } = useReactFlow();
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(
      ([entry]) => entry && setSize(`${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`),
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const show = useCallback(() => void fitView({ padding: PADDING, maxZoom: 1.1 }), [fitView]);
  useEffect(() => {
    if (aim.current === target) return;
    aim.current = target;
    held.current = target === null; // another card is chosen: the reader looks at it, nothing must move
  }, [target]);
  useEffect(() => {
    // Lets React Flow record the new nodes before working out the frame.
    const timer = setTimeout(() => {
      if (held.current) return;
      if (target) void fitView({ nodes: [{ id: target }], padding: 1, maxZoom: 1 });
      else show();
    }, 80);
    return () => clearTimeout(timer);
  }, [shape, size, target, show, fitView]);
  return {
    box,
    hold: useCallback(() => {
      held.current = true;
    }, []),
    release: useCallback(() => {
      held.current = false;
    }, []),
    fit: useCallback(() => {
      // After a card was looked for, new cards must not bring the view back to it.
      held.current = aim.current !== null;
      show();
    }, [show]),
  };
}
