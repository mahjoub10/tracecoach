/** The graph engine is more than a third of the page: it is only loaded when a graph is shown. */
import { type ComponentType, lazy, Suspense } from "react";
import { useLocale } from "../hooks";

function withLoading<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const Graph = lazy(load) as unknown as ComponentType<P>;
  return function LazyGraph(props: P) {
    const { t } = useLocale();
    return (
      <Suspense
        fallback={
          <p className="empty" role="status">
            {t("Chargement du graphe…", "Loading the graph…")}
          </p>
        }
      >
        <Graph {...props} />
      </Suspense>
    );
  };
}

export const GraphView = withLoading(() => import("./GraphView"));
export const InventoryGraph = withLoading(() => import("./InventoryGraph"));
