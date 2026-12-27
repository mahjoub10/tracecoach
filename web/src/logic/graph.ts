/** Turns a conversation into placed nodes and links. No React: `buildGraph` gives the same graph for the same conversation. */
import { modelName } from "../format";
import { type GraphEdge, type GraphNode, toolTarget } from "./nodes";
import { type Agent, type Answer, type Call, callCosts, MAIN, type Session, spawnCalls, sumCost } from "./session";

const ROW = 76;
const WIDTH = { user: 146, agent: 204, llm: 204, item: 236 };
const GAP = { user: 44, llm: 48, child: 28, item: 72 };
/** Beyond this, the least used ones are folded. */
const SHOWN = 5;
/** Where the first agent starts, after the user. */
const START = WIDTH.user + GAP.user;

/** The most used ones, in their order of appearance so that cards do not move, then the others. One alone is not worth folding. */
function fold<T>(all: T[], weight: (item: T) => number): [shown: T[], hidden: T[]] {
  if (all.length <= SHOWN + 1) return [all, []];
  const best = new Set(all.toSorted((a, b) => weight(b) - weight(a)).slice(0, SHOWN));
  return [all.filter((item) => best.has(item)), all.filter((item) => !best.has(item))];
}

/** An agent being placed: its cards go from left to right, itself, its models, then what it uses. */
interface Lane {
  agent: Agent;
  /** The main conversation, always unfolded. */
  main: boolean;
  id: string;
  x: number;
  width: number;
  modelX: number;
  itemX: number;
  answers: Answer[];
  models: string[];
  /** Model in use: what it starts is linked to it. */
  current: string;
}

interface ToolGroup {
  id: string;
  kind: "tool" | "mcp";
  label: string;
  calls: Call[];
}

/** Draws one card, and all that follows from it, at a height; gives the height taken. */
type Item = (y: number) => number;

const toolId = (agent: string, name: string) => {
  const { kind, label } = toolTarget(name);
  return `${kind}:${agent}:${label}`;
};
const moreId = (agent: string, what: "tools" | "agents") => `more:${agent}:${what}`;
const modelId = ({ agent }: Lane, model: string) => `llm:${agent.id}:${model}`;
const latestDetail = (calls: Call[]) => (calls.findLast((c) => c.running) ?? calls.at(-1))?.detail ?? "";
const errorsOf = (calls: Call[]) => calls.filter((c) => c.error).length;

class GraphBuilder {
  readonly nodes: GraphNode[] = [];
  readonly edges: GraphEdge[] = [];
  private readonly session: Session;
  private readonly open: ReadonlySet<string>;
  /** The tool call that created each sub-agent. */
  private readonly spawned: Map<string, Agent>;
  private readonly prices: Map<string, number | null>;
  private readonly calls: Map<string, Call[]>;
  private readonly answers: Map<string, Answer[]>;
  /** Sub-agents started by each agent. */
  private readonly children = new Map<string, Agent[]>();
  private readonly total: number | null;
  /** Agents already placed, or folded into another card. */
  private readonly seen = new Set<string>();

  constructor(session: Session, open: ReadonlySet<string>) {
    this.session = session;
    this.open = open;
    this.spawned = spawnCalls(session);
    this.prices = callCosts(session);
    this.calls = Map.groupBy(session.calls.values(), (c) => c.agent);
    this.answers = Map.groupBy(session.answers.values(), (a) => a.agent);
    this.total = sumCost(session.answers.values());
    for (const [callId, child] of this.spawned) {
      const parent = session.calls.get(callId)!.agent;
      this.children.set(parent, [...(this.children.get(parent) ?? []), child]);
    }
  }

  build(): this {
    const main = this.session.agents.get(MAIN);
    let y = main ? this.place(main, START, 0) : 0;
    // Sub-agents whose starting call is unknown come below, in the column of the tools.
    const lostX = START + WIDTH.agent + GAP.llm + WIDTH.llm + GAP.item;
    const known = new Set([...this.spawned.values()].map((a) => a.id));
    for (const agent of this.session.agents.values()) if (!known.has(agent.id)) y += this.place(agent, lostX, y);
    return this;
  }

  private node(data: Partial<GraphNode> & Pick<GraphNode, "id" | "kind" | "label" | "x" | "y" | "width" | "agent">): void {
    this.nodes.push({ count: 0, cost: null, share: null, errors: 0, active: false, last: "", callIds: [], ...data });
  }

  private edge(source: string, target: string, data: Partial<GraphEdge> = {}): void {
    this.edges.push({ id: `${source}>${target}`, source, target, count: 0, active: false, loop: false, ...data });
  }

  /** Part of the price of the conversation. */
  private share(cost: number | null): number | null {
    return cost !== null && this.total ? cost / this.total : null;
  }

  private callFigures(calls: Call[]) {
    const cost = sumCost(calls.map((c) => ({ cost: this.prices.get(c.id) ?? null })));
    return {
      count: calls.length,
      errors: errorsOf(calls),
      active: calls.some((c) => c.running),
      cost,
      share: this.share(cost),
      last: latestDetail(calls),
      callIds: calls.map((c) => c.id),
    };
  }

  /** A folded agent speaks for its whole family. */
  private agentFigures(agents: Agent[]) {
    const answers = agents.flatMap((a) => this.answers.get(a.id) ?? []);
    const calls = agents.flatMap((a) => this.calls.get(a.id) ?? []);
    const cost = sumCost(answers);
    return {
      count: answers.length,
      errors: errorsOf(calls),
      active: agents.some((a) => a.running),
      cost,
      share: this.share(cost),
      last: latestDetail(calls),
    };
  }

  /** An agent and all those it started, directly or not. */
  private family(agent: Agent, known = new Set<string>()): Agent[] {
    if (known.has(agent.id)) return [];
    known.add(agent.id);
    return [agent, ...(this.children.get(agent.id) ?? []).flatMap((child) => this.family(child, known))];
  }

  private familyCost(agent: Agent): number {
    return sumCost(this.family(agent).flatMap((a) => this.answers.get(a.id) ?? [])) ?? 0;
  }

  private laneOf(agent: Agent, x: number): Lane {
    const main = agent.id === MAIN;
    const width = main ? WIDTH.agent : WIDTH.item;
    const answers = this.answers.get(agent.id) ?? [];
    const modelX = x + width + (main ? GAP.llm : GAP.child);
    return {
      agent,
      main,
      id: `agent:${agent.id}`,
      x,
      width,
      modelX,
      itemX: modelX + WIDTH.llm + GAP.item,
      answers,
      models: answers.length ? [...new Set(answers.map((a) => a.model))] : ["?"],
      current: answers.at(-1)?.model ?? "?",
    };
  }

  /** Places an agent, and what it uses when unfolded, from `top` down. Gives the height taken. */
  private place(agent: Agent, x: number, top: number): number {
    if (this.seen.has(agent.id)) return 0;
    this.seen.add(agent.id);
    const lane = this.laneOf(agent, x);
    return lane.main || this.open.has(lane.id) ? this.placeOpen(lane, top) : this.placeFolded(lane, top);
  }

  private placeFolded(lane: Lane, top: number): number {
    const all = this.family(lane.agent);
    for (const { id } of all) this.seen.add(id);
    const height = lane.models.length * ROW;
    const middle = top + (height - ROW) / 2;
    this.addAgent(lane, middle, { open: false, ...this.agentFigures(all) });
    this.addModels(lane, middle);
    return height;
  }

  private placeOpen(lane: Lane, top: number): number {
    const { agent, answers, main, models } = lane;
    const items = [...this.toolItems(lane), ...this.agentItems(lane)];
    // The heights are only known once the items are drawn: they start at the top, then move down when the models take more room.
    const first = this.nodes.length;
    let used = 0;
    for (const draw of items) used += draw(top + used);
    const height = Math.max(ROW, used, models.length * ROW);
    for (const placed of this.nodes.slice(first)) placed.y += (height - used) / 2;

    const middle = top + (height - ROW) / 2;
    this.addAgent(lane, middle, { count: answers.length, cost: sumCost(answers), active: agent.running, ...(!main && { open: true }) });
    this.addModels(lane, middle);
    if (main) this.addUser(lane, middle);
    return height;
  }

  private addUser({ id }: Lane, y: number): void {
    const count = this.session.turns.length;
    this.node({ id: "user", kind: "user", label: "", agent: MAIN, x: 0, y, width: WIDTH.user, count });
    this.edge("user", id, { count });
  }

  private addAgent({ id, agent, x, width }: Lane, y: number, figures: Partial<GraphNode>): void {
    this.node({ id, kind: "agent", label: agent.type, agent: agent.id, x, y, width, ...figures });
  }

  /** The model is always shown, even for a folded sub-agent: it makes the price. */
  private addModels(lane: Lane, middle: number): void {
    const { agent, answers, models, current } = lane;
    models.forEach((model, index) => {
      const id = modelId(lane, model);
      const own = answers.filter((a) => a.model === model);
      const active = agent.thinking && model === current;
      this.node({
        id,
        kind: "llm",
        label: model === "?" ? "…" : modelName(model),
        agent: agent.id,
        model,
        active,
        x: lane.modelX,
        y: middle + (index - (models.length - 1) / 2) * ROW,
        width: WIDTH.llm,
        count: own.length,
        cost: sumCost(own),
      });
      this.edge(lane.id, id, { count: own.length, active });
    });
  }

  /** Tools of an agent, one group for each tool or MCP server; those that started a sub-agent are left out. */
  private toolGroups({ agent }: Lane): ToolGroup[] {
    const groups = new Map<string, ToolGroup>();
    for (const call of this.calls.get(agent.id) ?? []) {
      if (this.spawned.has(call.id)) continue;
      const { kind, label } = toolTarget(call.name);
      const id = toolId(agent.id, call.name);
      const group = groups.get(id) ?? { id, kind, label, calls: [] };
      group.calls.push(call);
      groups.set(id, group);
    }
    return [...groups.values()];
  }

  private toolItems(lane: Lane): Item[] {
    const [shown, hidden] = fold(this.toolGroups(lane), (g) => g.calls.length);
    const item = (group: ToolGroup) => (y: number) => this.drawTool(lane, group, y);
    if (!hidden.length) return shown.map(item);
    const figures = this.callFigures(hidden.flatMap((g) => g.calls));
    const more: Item = (y) => this.drawMore(lane, "tools", hidden.length, figures, y);
    return [...shown.map(item), more, ...(this.open.has(moreId(lane.agent.id, "tools")) ? hidden.map(item) : [])];
  }

  private agentItems(lane: Lane): Item[] {
    const team = (this.children.get(lane.agent.id) ?? []).filter((child) => !this.seen.has(child.id));
    const [shown, hidden] = fold(team, (a) => this.familyCost(a));
    const item = (child: Agent) => (y: number) => this.drawAgent(lane, child, y);
    if (!hidden.length) return shown.map(item);
    const all = hidden.flatMap((a) => this.family(a));
    const more: Item = (y) => this.drawMore(lane, "agents", hidden.length, this.agentFigures(all), y);
    if (this.open.has(moreId(lane.agent.id, "agents"))) return [...shown.map(item), more, ...hidden.map(item)];
    for (const { id } of all) this.seen.add(id);
    return [...shown.map(item), more];
  }

  private drawTool(lane: Lane, { id, kind, label, calls }: ToolGroup, y: number): number {
    const figures = this.callFigures(calls);
    this.node({ id, kind, label, agent: lane.agent.id, x: lane.itemX, y, width: WIDTH.item, ...figures });
    this.edge(modelId(lane, lane.current), id, {
      count: figures.count,
      active: figures.active,
      loop: calls.some((c) => c.end !== null),
    });
    return ROW;
  }

  private drawAgent(lane: Lane, child: Agent, y: number): number {
    const height = this.place(child, lane.itemX, y);
    const active = this.family(child).some((a) => a.running);
    if (height) this.edge(modelId(lane, lane.current), `agent:${child.id}`, { count: 1, active, loop: !active });
    return height;
  }

  /** The card that stands for the folded ones; unfolded, it no longer counts anything. */
  private drawMore(lane: Lane, what: "tools" | "agents", size: number, figures: Partial<GraphNode>, y: number): number {
    const id = moreId(lane.agent.id, what);
    const open = this.open.has(id);
    this.node({
      id,
      kind: "more",
      label: "",
      agent: lane.agent.id,
      x: lane.itemX,
      y,
      width: WIDTH.item,
      open,
      folded: { what, size },
      ...(!open && figures),
    });
    this.edge(modelId(lane, lane.current), id, open ? {} : { count: figures.count ?? 0, active: figures.active ?? false });
    return ROW;
  }
}

/** A tree read from left to right, without crossing links. `open` holds the cards to unfold. */
export function buildGraph(session: Session, open: ReadonlySet<string> = new Set()): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const { nodes, edges } = new GraphBuilder(session, open).build();
  return { nodes, edges };
}

/** Gives the card that shows a call among those on the screen, itself or the one that hides it. */
export function cardOf(session: Session, shown: ReadonlySet<string>): (call: Call) => string | undefined {
  const spawned = spawnCalls(session);
  const starts = new Map([...spawned].map(([start, agent]) => [agent.id, start]));
  return (call) => {
    const child = spawned.get(call.id);
    const own = child ? [`agent:${child.id}`, moreId(call.agent, "agents")] : [toolId(call.agent, call.name), moreId(call.agent, "tools")];
    const found = own.find((id) => shown.has(id));
    if (found) return found;
    const seen = new Set<string>();
    for (let agent: string | undefined = call.agent; agent && agent !== MAIN && !seen.has(agent); ) {
      seen.add(agent);
      if (shown.has(`agent:${agent}`)) return `agent:${agent}`;
      agent = session.calls.get(starts.get(agent) ?? "")?.agent;
      if (agent && shown.has(moreId(agent, "agents"))) return moreId(agent, "agents");
    }
    return undefined;
  };
}

/** The card of a call, and what to unfold to see it. Null when the conversation does not hold this call. */
export function locateCall(session: Session, open: ReadonlySet<string>, callId: string): { id: string; open: ReadonlySet<string> } | null {
  const call = session.calls.get(callId);
  if (!call) return null;
  const spawned = spawnCalls(session);
  const starts = new Map([...spawned].map(([start, agent]) => [agent.id, start]));
  // From the agent that made the call up to the main conversation.
  const agents: string[] = [];
  for (let agent: string | undefined = call.agent; agent && !agents.includes(agent); ) {
    agents.push(agent);
    agent = session.calls.get(starts.get(agent) ?? "")?.agent;
  }
  const child = spawned.get(callId);
  const id = child ? `agent:${child.id}` : toolId(call.agent, call.name);
  const shown = (cards: ReadonlySet<string>) => buildGraph(session, cards).nodes.some((n) => n.id === id);
  const unfolded = new Set([...open, ...agents.filter((a) => a !== MAIN).map((a) => `agent:${a}`)]);
  if (shown(unfolded)) return { id, open: unfolded };
  const everything = new Set([...unfolded, ...agents.flatMap((a) => [moreId(a, "tools"), moreId(a, "agents")])]);
  return shown(everything) ? { id, open: everything } : null;
}
