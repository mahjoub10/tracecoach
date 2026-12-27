import { type ReactNode, useMemo, useState } from "react";
import type { InventoryItem, ItemKind } from "../../../src/shared/types";
import { api } from "../api";
import { GraphFrame } from "../components/GraphFrame";
import { InventoryTable, itemKinds } from "../components/InventoryTable";
import { InventoryGraph } from "../components/lazyGraphs";
import { Page, Pending, Section, Segmented } from "../components/ui";
import { useLoad, useLocale, useStored } from "../hooks";
import { filterItems, itemId, KINDS } from "../logic/inventory";

type Kind = ItemKind | "";

/** What the user asks to see, shared by the table and the graph. */
interface Filters {
  /** "" = every category. */
  kind: Kind;
  search: string;
  usedOnly: boolean;
  /** Graph only: every category open. */
  all: boolean;
}

const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) => (
  <label>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {children}
  </label>
);

interface FilterBarProps {
  items: InventoryItem[];
  filters: Filters;
  onChange: (change: Partial<Filters>) => void;
  graph: boolean;
}

function FilterBar({ items, filters: { kind, search, usedOnly, all }, onChange, graph }: FilterBarProps) {
  const l = useLocale();
  const { t } = l;
  const names = itemKinds(l);
  return (
    <div className="row filters">
      <select aria-label={t("Catégorie", "Category")} value={kind} onChange={(e) => onChange({ kind: e.target.value as Kind })}>
        <option value="">
          {t("Tout", "Everything")} ({items.length})
        </option>
        {KINDS.map((id) => (
          <option key={id} value={id}>
            {names[id]} ({items.filter((i) => i.kind === id).length})
          </option>
        ))}
      </select>
      <input
        type="search"
        aria-label={t("Rechercher", "Search")}
        placeholder={t("Rechercher…", "Search…")}
        value={search}
        onChange={(e) => onChange({ search: e.target.value })}
      />
      <Check checked={usedOnly} onChange={(next) => onChange({ usedOnly: next })}>
        {t("Déjà utilisés seulement", "Already used only")}
      </Check>
      {graph && (
        <Check checked={all && !kind} onChange={(next) => onChange({ kind: "", all: next })}>
          {t("Tout afficher", "Show everything")}
        </Check>
      )}
    </div>
  );
}

interface MapProps {
  items: InventoryItem[];
  filters: Filters;
  onKind: (kind: Kind) => void;
  /** Element whose details are shown. */
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Address of the graph alone; missing when it already is. */
  href?: string;
}

function InventoryMap({ items, filters: { kind, all }, onKind, selected, onSelect, href }: MapProps) {
  const chosen = items.find((i) => itemId(i) === selected);
  return (
    <div className="map">
      <GraphFrame {...(href && { href })}>
        <InventoryGraph items={items} kind={kind} all={all} selected={selected} onKind={onKind} onSelect={onSelect} />
        {chosen && (
          <div className="map-detail" role="status">
            <InventoryTable items={[chosen]} />
          </div>
        )}
      </GraphFrame>
    </div>
  );
}

function InventoryTables({ items }: { items: InventoryItem[] }) {
  const names = itemKinds(useLocale());
  return KINDS.map((id) => {
    const rows = items.filter((i) => i.kind === id);
    return (
      rows.length > 0 && (
        <Section key={id} title={`${names[id]} (${rows.length})`}>
          <InventoryTable items={rows} />
        </Section>
      )
    );
  });
}

/** Everything Claude Code has on this computer. `alone`: the full graph fills its own tab. */
export function Toolbox({ alone = false }: { alone?: boolean }) {
  const { t } = useLocale();
  const { data: items, error, loading, reload } = useLoad(api.inventory);
  const [view, setView] = useStored<"table" | "graph">("toolbox-view", "table");
  const [filters, setFilters] = useState<Filters>({ kind: "", search: "", usedOnly: false, all: alone });
  const { kind, search, usedOnly } = filters;
  const [selected, setSelected] = useState<string | null>(null);
  const shown = useMemo(() => filterItems(items ?? [], kind, search, usedOnly), [items, kind, search, usedOnly]);
  const change = (part: Partial<Filters>) => setFilters((old) => ({ ...old, ...part }));

  if (!items)
    return (
      <Pending error={error} onRetry={reload}>
        {t("Recherche sur ton ordinateur, quelques secondes…", "Searching your computer, a few seconds…")}
      </Pending>
    );
  const bar = <FilterBar items={items} filters={filters} onChange={change} graph={alone || view === "graph"} />;
  const map = { items: shown, filters, onKind: (next: Kind) => change({ kind: next }), selected, onSelect: setSelected };
  if (alone)
    return (
      <div className="toolbox-alone">
        {bar}
        <InventoryMap {...map} />
      </div>
    );
  return (
    <Page
      wide
      title={t("Boîte à outils", "Toolbox")}
      intro={t(
        "Tout ce que Claude Code a sur cet ordinateur, et ce dont tu te sers vraiment.",
        "Everything Claude Code has on this computer, and what you really use.",
      )}
      tools={
        <>
          <Segmented
            label={t("Affichage", "Display")}
            value={view}
            onChange={setView}
            options={[
              ["table", t("Tableau", "Table")],
              ["graph", t("Graphe", "Graph")],
            ]}
          />
          <button type="button" disabled={loading} onClick={reload}>
            {t("Actualiser", "Refresh")}
          </button>
        </>
      }
    >
      {bar}
      {!shown.length && <p className="empty">{t("Rien ne correspond à ta recherche.", "Nothing matches your search.")}</p>}
      {view === "table" && <InventoryTables items={shown} />}
      {view === "graph" && shown.length > 0 && (
        <>
          <p className="muted">
            {t(
              "Clique sur une catégorie pour l'ouvrir ou la fermer, puis sur un élément pour lire son détail. En pointillés : jamais utilisé.",
              "Click a category to open or close it, then an element to read its details. Dashed: never used.",
            )}
          </p>
          <InventoryMap {...map} href="?view=toolbox" />
        </>
      )}
      <p className="muted">
        {t(
          "Utilisations comptées dans les conversations encore présentes. Un tiret veut dire « pas comptable ». Les secrets reconnaissables sont masqués, et les variables n'affichent que leur nom.",
          'Uses counted in the conversations still present. A dash means "cannot be counted". Recognisable secrets are hidden, and variables only show their name.',
        )}
      </p>
    </Page>
  );
}
