import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  NodeResizeControl,
  NodeResizer,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  ResizeControlVariant,
  addEdge,
  useEdgesState,
  useNodesState,
  useNodesInitialized,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
  type OnConnectEnd,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Expand,
  Eye,
  EyeOff,
  Gem,
  ImagePlus,
  LayoutTemplate,
  Lock,
  LockOpen,
  Lightbulb,
  Loader2,
  MapPin,
  Minimize2,
  Network,
  Plus,
  Search,
  SquareDashed,
  StickyNote,
  Swords,
  Trash2,
  Type,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { uploadImage } from "@/lib/upload-image";
import { missingTable } from "@/components/campaign/shared";

// ---------- modelo ----------

export const KINDS = {
  cena: { label: "Cena", icon: Clapperboard, color: "oklch(0.64 0.21 22)" },
  encontro: { label: "Encontro", icon: Swords, color: "oklch(0.72 0.17 50)" },
  item: { label: "Item", icon: Gem, color: "oklch(0.82 0.14 85)" },
  npc: { label: "NPC", icon: UserRound, color: "oklch(0.74 0.12 190)" },
  local: { label: "Local", icon: MapPin, color: "oklch(0.74 0.15 145)" },
  pista: { label: "Pista", icon: Search, color: "oklch(0.7 0.14 250)" },
  ideia: { label: "Ideia", icon: Lightbulb, color: "oklch(0.7 0.17 300)" },
  nota: { label: "Nota", icon: StickyNote, color: "oklch(0.78 0.03 80)" },
} satisfies Record<string, { label: string; icon: LucideIcon; color: string }>;
export type Kind = keyof typeof KINDS;
const KIND_LIST = Object.keys(KINDS) as Kind[];

const AREA_COLORS = [
  "oklch(0.64 0.21 22)",
  "oklch(0.72 0.17 50)",
  "oklch(0.74 0.15 145)",
  "oklch(0.7 0.14 250)",
  "oklch(0.7 0.17 300)",
  "oklch(0.78 0.03 80)",
];

type CardData = {
  kind: Kind;
  title: string;
  text: string;
  image?: string | undefined;
  collapsed?: boolean | undefined;
  expanded?: boolean | undefined;
  locked?: boolean | undefined;
};
type AreaData = { title: string; color: string; locked?: boolean | undefined };
type TextSize = "s" | "m" | "l" | "xl";
type TextData = { text: string; size: TextSize; color: string; locked?: boolean | undefined };
type CardNode = Node<CardData, "card">;
type AreaNode = Node<AreaData, "area">;
type TextNode = Node<TextData, "text">;
type MapNode = CardNode | AreaNode | TextNode;
type EdgeData = { dashed?: boolean | undefined };
type MapEdge = Edge<EdgeData>;

type BoardData = { nodes?: MapNode[]; edges?: MapEdge[]; locked?: boolean };
type Loaded = { nodes: MapNode[]; edges: MapEdge[]; locked: boolean };

const CARD_W = 280;
const TEXT_SIZES: Record<TextSize, { label: string; px: number }> = {
  s: { label: "P", px: 14 },
  m: { label: "M", px: 20 },
  l: { label: "G", px: 30 },
  xl: { label: "GG", px: 46 },
};
const TEXT_COLORS = [
  "oklch(0.93 0.01 80)",
  "oklch(0.64 0.21 22)",
  "oklch(0.82 0.14 85)",
  "oklch(0.74 0.15 145)",
  "oklch(0.7 0.14 250)",
  "oklch(0.7 0.17 300)",
];

const uid = () => crypto.randomUUID().slice(0, 12);
const kindOf = (k: unknown): Kind => (typeof k === "string" && k in KINDS ? (k as Kind) : "nota");

/** Nós que somem quando um cartão está "fechado": tudo o que sai dele pelas ligações. */
export function hiddenByCollapse(
  nodes: { id: string; type?: string | undefined; data: { collapsed?: unknown } }[],
  edges: { source: string; target: string }[],
) {
  const out = new Map<string, string[]>();
  for (const e of edges) out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
  const hidden = new Set<string>();
  for (const n of nodes) {
    if (n.type !== "card" || !n.data.collapsed) continue;
    const stack = [...(out.get(n.id) ?? [])];
    const seen = new Set([n.id]);
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      hidden.add(id);
      stack.push(...(out.get(id) ?? []));
    }
  }
  // um cartão fechado que ficou visível não pode sumir por causa de um ciclo que volta nele
  return hidden;
}

/** Só o que precisa ser guardado (sem seleção nem medidas). */
function serialize(nodes: MapNode[], edges: MapEdge[], locked: boolean) {
  return {
    locked,
    nodes: nodes.map((n) => {
      const o: Record<string, unknown> = {
        id: n.id,
        type: n.type,
        position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
        data: n.data,
      };
      if (n.type === "area") {
        o["width"] = Math.round(n.width ?? n.measured?.width ?? 420);
        o["height"] = Math.round(n.height ?? n.measured?.height ?? 300);
        o["zIndex"] = -1;
      } else if (n.width) o["width"] = Math.round(n.width);
      return o;
    }),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      ...(e.label ? { label: e.label } : {}),
      ...(e.data?.dashed ? { data: { dashed: true } } : {}),
    })),
  };
}

function loadBoard(raw: unknown): Loaded {
  const d = (raw && typeof raw === "object" ? raw : {}) as BoardData;
  const nodes = (Array.isArray(d.nodes) ? d.nodes : [])
    .filter((n) => n && typeof n.id === "string" && n.position)
    .map((n): MapNode => {
      if (n.type === "area") {
        const a = n.data as Partial<AreaData>;
        return {
          ...(n as AreaNode),
          zIndex: -1,
          data: { title: a.title ?? "Área", color: a.color ?? AREA_COLORS[0]!, locked: a.locked },
        };
      }
      if (n.type === "text") {
        const x = n.data as Partial<TextData>;
        return {
          ...(n as TextNode),
          width: n.width ?? 320,
          data: {
            text: x.text ?? "",
            size: x.size && x.size in TEXT_SIZES ? x.size : "l",
            color: x.color ?? TEXT_COLORS[0]!,
            locked: x.locked,
          },
        };
      }
      const c = n.data as Partial<CardData>;
      return {
        ...(n as CardNode),
        type: "card",
        width: n.width ?? CARD_W,
        data: {
          kind: kindOf(c.kind),
          title: c.title ?? "",
          text: c.text ?? "",
          image: c.image,
          collapsed: c.collapsed,
          expanded: c.expanded,
          locked: c.locked,
        },
      };
    });
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (Array.isArray(d.edges) ? d.edges : []).filter(
    (e) => e && ids.has(e.source) && ids.has(e.target),
  );
  return { nodes, edges, locked: !!d.locked };
}

// ---------- cartões ----------

type Ctx = {
  readOnly: boolean;
  childCount: (id: string) => number;
  toggle: (id: string) => void;
  patch: (id: string, p: Record<string, unknown>) => void;
};
const BoardCtx = createContext<Ctx>({
  readOnly: true,
  childCount: () => 0,
  toggle: () => {},
  patch: () => {},
});

/** Alça na borda direita para alargar o cartão/texto (a altura acompanha o conteúdo). */
function WidthHandle({ color, min }: { color: string; min: number }) {
  return (
    <NodeResizeControl
      position="right"
      variant={ResizeControlVariant.Line}
      minWidth={min}
      maxWidth={900}
      color={color}
      className="!w-2 !border-0 !bg-transparent hover:!bg-white/20"
    />
  );
}

const HANDLE =
  "!size-3.5 !border-2 !border-background !bg-white/70 opacity-0 transition-opacity group-hover:opacity-100 [.selected_&]:opacity-100";

function Handles() {
  return (
    <>
      <Handle id="t" type="source" position={Position.Top} className={HANDLE} />
      <Handle id="r" type="source" position={Position.Right} className={HANDLE} />
      <Handle id="b" type="source" position={Position.Bottom} className={HANDLE} />
      <Handle id="l" type="source" position={Position.Left} className={HANDLE} />
    </>
  );
}

function CardView({ id, data, selected }: NodeProps<CardNode>) {
  const { childCount, toggle, patch, readOnly } = useContext(BoardCtx);
  const k = KINDS[data.kind];
  const Icon = k.icon;
  const kids = childCount(id);
  const long = data.text.length > 260 || data.text.split("\n").length > 6;
  return (
    <div
      className="group relative w-full min-w-[200px] overflow-hidden rounded-xl border bg-[linear-gradient(160deg,oklch(0.21_0.01_40),oklch(0.14_0.005_40))] text-left shadow-[0_18px_40px_-20px_black] transition-[box-shadow,border-color] duration-200"
      style={{
        borderColor: selected ? k.color : "oklch(1 0 0 / 0.12)",
        boxShadow: selected
          ? `0 0 0 1px ${k.color}, 0 0 28px -6px ${k.color}, 0 18px 40px -20px black`
          : undefined,
      }}
    >
      <Handles />
      {selected && !readOnly && <WidthHandle color={k.color} min={200} />}
      <div className="h-1 w-full" style={{ background: k.color }} />
      {data.image && (
        <img
          src={data.image}
          alt=""
          draggable={false}
          className={`w-full object-cover ${data.expanded ? "max-h-80" : "h-36"}`}
          loading="lazy"
        />
      )}
      <div className="px-3.5 pb-3 pt-2.5">
        <div
          className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em]"
          style={{ color: k.color }}
        >
          <Icon className="size-3.5" /> {k.label}
          {data.locked && <Lock className="ml-auto size-3 text-muted-foreground" />}
        </div>
        <div className="font-display text-[17px] font-bold leading-snug text-foreground">
          {data.title || <span className="text-muted-foreground/60">Sem título</span>}
        </div>
        {data.text && (
          <p
            className={`mt-1.5 whitespace-pre-wrap break-words text-[13.5px] leading-[1.55] text-foreground/85 ${data.expanded ? "" : "line-clamp-6"}`}
          >
            {data.text}
          </p>
        )}
        {(long || data.image) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              patch(id, { expanded: !data.expanded });
            }}
            className="nodrag mt-1.5 text-[11px] font-semibold hover:underline"
            style={{ color: k.color }}
          >
            {data.expanded ? "Recolher" : "Ver tudo"}
          </button>
        )}
        {kids > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggle(id);
            }}
            className="nodrag mt-2 flex items-center gap-1 rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            {data.collapsed ? (
              <ChevronRight className="size-3" />
            ) : (
              <ChevronDown className="size-3" />
            )}
            {data.collapsed ? `Abrir (${kids})` : `Fechar ligações (${kids})`}
          </button>
        )}
      </div>
    </div>
  );
}

/** Texto solto no mapa, sem cartão. Duplo clique para escrever. */
function TextView({ id, data, selected }: NodeProps<TextNode>) {
  const { patch, readOnly } = useContext(BoardCtx);
  const [editing, setEditing] = useState(false);
  const size = TEXT_SIZES[data.size];
  const style = {
    color: data.color,
    fontSize: size.px,
    lineHeight: 1.25,
    textShadow: "0 2px 12px oklch(0 0 0 / 0.8)",
  };
  const font = data.size === "l" || data.size === "xl" ? "font-display font-bold" : "font-medium";
  return (
    <div
      className={`group relative w-full rounded-lg px-2 py-1 ${selected ? "outline-dashed outline-1 outline-white/40" : ""}`}
      onDoubleClick={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        setEditing(true);
      }}
    >
      {selected && !readOnly && <WidthHandle color={data.color} min={60} />}
      {data.locked && <Lock className="absolute -right-1 -top-1 size-3 text-muted-foreground" />}
      {editing ? (
        <textarea
          autoFocus
          defaultValue={data.text}
          onBlur={(e) => {
            patch(id, { text: e.target.value });
            setEditing(false);
          }}
          onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()}
          rows={Math.max(1, data.text.split("\n").length)}
          className={`nodrag nowheel block w-full resize-none bg-transparent outline-none ${font}`}
          style={style}
        />
      ) : (
        <div className={`whitespace-pre-wrap break-words ${font}`} style={style}>
          {data.text || <span className="opacity-40">Texto livre</span>}
        </div>
      )}
    </div>
  );
}

function AreaView({ data, selected }: NodeProps<AreaNode>) {
  const { readOnly } = useContext(BoardCtx);
  return (
    <>
      <NodeResizer
        isVisible={selected && !readOnly && !data.locked}
        minWidth={220}
        minHeight={160}
        color={data.color}
        handleClassName="pointer-events-auto"
        lineClassName="pointer-events-auto"
      />
      <div
        className="pointer-events-none size-full rounded-2xl border-2 border-dashed"
        style={{
          borderColor: `color-mix(in oklch, ${data.color} 55%, transparent)`,
          background: `linear-gradient(160deg, color-mix(in oklch, ${data.color} 14%, transparent), color-mix(in oklch, ${data.color} 4%, transparent))`,
        }}
      >
        <div
          className={`area-drag pointer-events-auto inline-flex items-center gap-2 rounded-br-xl rounded-tl-2xl px-4 py-2 font-display text-lg font-bold uppercase tracking-[0.2em] ${data.locked || readOnly ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}`}
          style={{
            color: data.color,
            background: `color-mix(in oklch, ${data.color} 16%, transparent)`,
          }}
          title={data.locked ? "Área fixa" : "Arraste por aqui para mover a área"}
        >
          {data.title}
          {data.locked && <Lock className="size-3.5 opacity-70" />}
        </div>
      </div>
    </>
  );
}

const nodeTypes = { card: CardView, area: AreaView, text: TextView } as unknown as NodeTypes;

// ---------- lista de mapas ----------

type BoardRow = { id: string; name: string; shared: boolean };

export function CampaignBoards({ campaignId, isGm }: { campaignId: string; isGm: boolean }) {
  const qc = useQueryClient();
  const key = ["campaign-boards", campaignId];
  const {
    data: boards = [],
    error,
    isLoading,
  } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_boards")
        .select("id, name, shared")
        .eq("campaign_id", campaignId)
        .order("created_at");
      if (error) throw error;
      return data as BoardRow[];
    },
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const current = boards.find((b) => b.id === openId) ?? boards[0] ?? null;

  async function create() {
    const { data, error } = await supabase
      .from("campaign_boards")
      .insert({ campaign_id: campaignId, name: `Mapa ${boards.length + 1}` })
      .select("id, name, shared")
      .single();
    if (error) return alert(error.message);
    qc.setQueryData<BoardRow[]>(key, (old) => [...(old ?? []), data as BoardRow]);
    setOpenId(data.id);
  }
  async function patch(b: BoardRow, p: Partial<BoardRow>) {
    qc.setQueryData<BoardRow[]>(key, (old) =>
      (old ?? []).map((x) => (x.id === b.id ? { ...x, ...p } : x)),
    );
    await supabase.from("campaign_boards").update(p).eq("id", b.id);
  }
  async function remove(b: BoardRow) {
    if (!confirm(`Apagar o mapa "${b.name}" e tudo que está nele?`)) return;
    await supabase.from("campaign_boards").delete().eq("id", b.id);
    qc.setQueryData<BoardRow[]>(key, (old) => (old ?? []).filter((x) => x.id !== b.id));
    setOpenId(null);
  }

  if (isLoading)
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-5 animate-spin text-primary" />
      </div>
    );
  if (error)
    return (
      <p className="rounded-2xl border border-dashed border-white/15 px-6 py-10 text-center text-sm text-muted-foreground">
        {missingTable(error)
          ? "Rode o arquivo supabase/campanha-notas-mapa.sql no Supabase para ativar o mapa mental."
          : (error as Error).message}
      </p>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {boards.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setOpenId(b.id)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${current?.id === b.id ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
          >
            <Network className="size-3" /> {b.name}
          </button>
        ))}
        {isGm && (
          <button
            type="button"
            onClick={() => void create()}
            className="flex items-center gap-1 rounded-full border border-dashed border-white/20 px-3 py-1 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground"
          >
            <Plus className="size-3" /> Novo mapa
          </button>
        )}
        {isGm && current && (
          <div className="ml-auto flex items-center gap-2">
            <input
              key={current.id}
              defaultValue={current.name}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== current.name) void patch(current, { name: v });
              }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="w-40 rounded-md border border-white/10 bg-black/30 px-2 py-1 text-xs text-foreground focus:border-primary/50 focus:outline-none"
              aria-label="Nome do mapa"
            />
            <button
              type="button"
              onClick={() => void remove(current)}
              className="rounded-md p-1.5 text-muted-foreground hover:text-destructive"
              aria-label="Apagar mapa"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        )}
      </div>
      {current ? (
        <ReactFlowProvider key={current.id}>
          <BoardEditor boardId={current.id} readOnly={!isGm} />
        </ReactFlowProvider>
      ) : (
        <div className="flex h-[50vh] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 text-sm text-muted-foreground">
          <Network className="size-8 text-primary/60" />
          {isGm
            ? "Crie um mapa para ligar cenas, encontros, itens e ideias."
            : "O mestre ainda não compartilhou nenhum mapa."}
          {isGm && (
            <button
              type="button"
              onClick={() => void create()}
              className="rounded-lg border border-primary/40 bg-primary/10 px-4 py-2 font-semibold text-foreground hover:bg-primary/20"
            >
              Criar mapa
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- editor ----------

function BoardEditor({ boardId, readOnly }: { boardId: string; readOnly: boolean }) {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["campaign-board", boardId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_boards")
        .select("data")
        .eq("id", boardId)
        .single();
      if (error) throw error;
      return loadBoard(data.data);
    },
    staleTime: Infinity,
  });

  // jogadores acompanham o que o mestre muda
  useEffect(() => {
    if (!readOnly) return;
    const ch = supabase
      .channel(`board-${boardId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "campaign_boards", filter: `id=eq.${boardId}` },
        () => void refetch(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [boardId, readOnly, refetch]);

  if (isLoading || !data)
    return (
      <div className="flex h-[72vh] items-center justify-center rounded-2xl border border-border">
        <Loader2 className="size-5 animate-spin text-primary" />
      </div>
    );
  return <Board boardId={boardId} initial={data} readOnly={readOnly} />;
}

export function Board({
  boardId,
  initial,
  readOnly,
}: {
  boardId: string;
  initial: Loaded;
  readOnly: boolean;
}) {
  const [nodes, setNodes, onNodesChange] = useNodesState<MapNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<MapEdge>(initial.edges);
  const { screenToFlowPosition, setCenter, fitView } = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [uploading, setUploading] = useState(false);
  const [locked, setLocked] = useState(initial.locked);

  // jogadores: o mestre mudou o mapa
  useEffect(() => {
    if (!readOnly) return;
    setNodes(initial.nodes);
    setEdges(initial.edges);
  }, [initial, readOnly, setNodes, setEdges]);

  // ----- salvar (só o mestre) -----
  const saved = useRef(JSON.stringify(serialize(initial.nodes, initial.edges, initial.locked)));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<string>(saved.current);
  const flush = useCallback(async () => {
    if (latest.current === saved.current) return;
    const body = latest.current;
    setStatus("saving");
    const { error } = await supabase
      .from("campaign_boards")
      .update({ data: JSON.parse(body) as Json, updated_at: new Date().toISOString() })
      .eq("id", boardId);
    if (error) setStatus("error");
    else {
      saved.current = body;
      setStatus("saved");
    }
  }, [boardId]);
  useEffect(() => {
    if (readOnly) return;
    latest.current = JSON.stringify(serialize(nodes, edges, locked));
    if (latest.current === saved.current) return;
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 800);
  }, [nodes, edges, locked, readOnly, flush]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void flush();
    },
    [flush],
  );

  // ----- fechar/abrir ramos -----
  const childMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of edges) m.set(e.source, (m.get(e.source) ?? 0) + 1);
    return m;
  }, [edges]);
  const hidden = useMemo(
    () =>
      hiddenByCollapse(
        nodes as { id: string; type?: string; data: { collapsed?: unknown } }[],
        edges,
      ),
    [nodes, edges],
  );
  const toggle = useCallback(
    (id: string) =>
      setNodes((ns) =>
        ns.map((n) =>
          n.id === id && n.type === "card"
            ? { ...n, data: { ...n.data, collapsed: !n.data.collapsed } }
            : n,
        ),
      ),
    [setNodes],
  );
  const ctx = useMemo<Ctx>(
    () => ({
      readOnly,
      childCount: (id) => childMap.get(id) ?? 0,
      toggle,
      patch: (id, p) =>
        setNodes((ns) =>
          ns.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...p } } as MapNode) : n)),
        ),
    }),
    [readOnly, childMap, toggle, setNodes],
  );

  const colorOf = useCallback(
    (id: string) => {
      const n = nodes.find((x) => x.id === id);
      return n?.type === "card" ? KINDS[n.data.kind].color : "oklch(0.7 0.02 80)";
    },
    [nodes],
  );
  const shownNodes = useMemo(
    () =>
      nodes.map((n): MapNode => {
        const fixed = locked || !!n.data.locked;
        const base = { ...n, draggable: !fixed, hidden: hidden.has(n.id) };
        // a área só se move pela barra do título; o resto dela deixa arrastar a câmera
        return n.type === "area"
          ? { ...base, dragHandle: ".area-drag", className: "!pointer-events-none" }
          : base;
      }),
    [nodes, hidden, locked],
  );
  const shownEdges = useMemo(
    () =>
      edges.map((e): MapEdge => {
        const c = colorOf(e.source);
        return {
          ...e,
          hidden: hidden.has(e.source) || hidden.has(e.target),
          markerEnd: { type: MarkerType.ArrowClosed, color: c, width: 18, height: 18 },
          style: {
            stroke: c,
            strokeWidth: e.selected ? 3 : 2,
            strokeDasharray: e.data?.dashed ? "6 6" : undefined,
            filter: e.selected ? `drop-shadow(0 0 6px ${c})` : undefined,
          },
          labelStyle: { fill: "oklch(0.92 0 0)", fontSize: 11, fontWeight: 600 },
          labelBgStyle: { fill: "oklch(0.14 0.005 40)", fillOpacity: 0.95 },
          labelBgPadding: [6, 3] as [number, number],
          labelBgBorderRadius: 6,
        };
      }),
    [edges, hidden, colorOf],
  );

  // ----- criar -----
  const center = useCallback(() => {
    const r = wrap.current?.getBoundingClientRect();
    const p = screenToFlowPosition({
      x: (r?.left ?? 0) + (r?.width ?? 800) / 2,
      y: (r?.top ?? 0) + (r?.height ?? 600) / 2,
    });
    return { x: p.x - 125 + (Math.random() - 0.5) * 60, y: p.y - 60 + (Math.random() - 0.5) * 60 };
  }, [screenToFlowPosition]);

  const select = useCallback(
    (ids: string[]) => {
      setNodes((ns) => ns.map((n) => ({ ...n, selected: ids.includes(n.id) })));
      setEdges((es) => es.map((e) => ({ ...e, selected: false })));
    },
    [setNodes, setEdges],
  );

  const addCard = useCallback(
    (kind: Kind, extra: Partial<CardData> = {}, position = center()) => {
      const n: CardNode = {
        id: uid(),
        type: "card",
        position,
        width: CARD_W,
        data: { kind, title: extra.title ?? "", text: extra.text ?? "", image: extra.image },
        selected: true,
      };
      setNodes((ns) => [...ns.map((x) => ({ ...x, selected: false })), n]);
      return n;
    },
    [center, setNodes],
  );

  function addArea() {
    const p = center();
    const n: AreaNode = {
      id: uid(),
      type: "area",
      position: { x: p.x - 100, y: p.y - 80 },
      width: 480,
      height: 320,
      zIndex: -1,
      data: { title: "Nova área", color: AREA_COLORS[nodes.length % AREA_COLORS.length]! },
    };
    setNodes((ns) => [...ns, n]);
  }

  function addText() {
    const p = center();
    const n: TextNode = {
      id: uid(),
      type: "text",
      position: p,
      width: 320,
      data: { text: "", size: "l", color: TEXT_COLORS[0]! },
      selected: true,
    };
    setNodes((ns) => [...ns.map((x) => ({ ...x, selected: false })), n]);
  }

  /** Cena com encontro, item e pista já ligados — um ponto de partida. */
  function addSceneTemplate() {
    const p = center();
    const scene: CardNode = {
      id: uid(),
      type: "card",
      position: { x: p.x, y: p.y - 160 },
      data: { kind: "cena", title: "Nova cena", text: "Onde os jogadores chegam e o que veem." },
    };
    const kids: CardNode[] = (["encontro", "item", "pista"] as const).map((kind, i) => ({
      id: uid(),
      type: "card",
      position: { x: p.x + (i - 1) * 290, y: p.y + 110 },
      data: { kind, title: KINDS[kind].label, text: "" },
    }));
    setNodes((ns) => [
      ...ns.map((x) => ({ ...x, selected: false })),
      { ...scene, selected: true },
      ...kids,
    ]);
    setEdges((es) => [
      ...es,
      ...kids.map((k) => ({
        id: uid(),
        source: scene.id,
        target: k.id,
        sourceHandle: "b",
        targetHandle: "t",
      })),
    ]);
  }

  const onConnect = useCallback(
    (c: Connection) => {
      if (c.source === c.target) return;
      setEdges((es) => addEdge({ ...c, id: uid() }, es));
    },
    [setEdges],
  );

  // soltar a ligação no vazio cria um cartão novo já ligado
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, state) => {
      if (readOnly || state.isValid || !state.fromNode) return;
      const pt = "changedTouches" in event ? event.changedTouches[0] : event;
      if (!pt) return;
      const pos = screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      const from = state.fromNode as unknown as MapNode;
      const kind: Kind = from.type === "card" && from.data.kind === "cena" ? "encontro" : "ideia";
      const n = addCard(kind, {}, { x: pos.x - 125, y: pos.y - 20 });
      setEdges((es) => [
        ...es,
        {
          id: uid(),
          source: from.id,
          target: n.id,
          sourceHandle: state.fromHandle?.id ?? null,
          targetHandle: null,
        },
      ]);
    },
    [readOnly, screenToFlowPosition, addCard, setEdges],
  );

  // ----- áreas levam junto o que está dentro -----
  const dragInside = useRef<{
    start: { x: number; y: number };
    kids: Map<string, { x: number; y: number }>;
  } | null>(null);
  function onNodeDragStart(_: unknown, node: MapNode) {
    if (node.type !== "area") {
      dragInside.current = null;
      return;
    }
    const w = node.width ?? node.measured?.width ?? 0;
    const h = node.height ?? node.measured?.height ?? 0;
    const kids = new Map<string, { x: number; y: number }>();
    for (const n of nodes) {
      if (n.id === node.id || n.type === "area" || n.data.locked) continue;
      const cx = n.position.x + (n.width ?? CARD_W) / 2;
      const cy = n.position.y + 40;
      if (
        cx > node.position.x &&
        cx < node.position.x + w &&
        cy > node.position.y &&
        cy < node.position.y + h
      )
        kids.set(n.id, { ...n.position });
    }
    dragInside.current = { start: { ...node.position }, kids };
  }
  function onNodeDrag(_: unknown, node: MapNode) {
    const d = dragInside.current;
    if (!d || node.type !== "area" || !d.kids.size) return;
    const dx = node.position.x - d.start.x;
    const dy = node.position.y - d.start.y;
    setNodes((ns) =>
      ns.map((n) => {
        const p = d.kids.get(n.id);
        return p ? { ...n, position: { x: p.x + dx, y: p.y + dy } } : n;
      }),
    );
  }

  // ----- imagens: arrastar arquivo ou colar -----
  const addImage = useCallback(
    async (file: File, position?: { x: number; y: number }) => {
      setUploading(true);
      try {
        const url = await uploadImage(file, "mapas");
        addCard("nota", { image: url, title: file.name.replace(/\.[^.]+$/, "") }, position);
      } catch (e) {
        alert(e instanceof Error ? e.message : "Não foi possível enviar a imagem.");
      } finally {
        setUploading(false);
      }
    },
    [addCard],
  );
  useEffect(() => {
    if (readOnly) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) {
        e.preventDefault();
        void addImage(f);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [readOnly, addImage]);

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);
  // enquadra tudo quando os cartões já têm tamanho (e ao entrar/sair da tela cheia)
  const inited = useNodesInitialized();
  useEffect(() => {
    if (!inited) return;
    const t = setTimeout(() => void fitView({ padding: 0.15, duration: 300, maxZoom: 1.1 }), 80);
    return () => clearTimeout(t);
  }, [full, inited, fitView]);

  // ----- painel de edição -----
  const selNodes = nodes.filter((n) => n.selected);
  const selEdges = edges.filter((e) => e.selected);
  const selNode = selNodes.length === 1 && selEdges.length === 0 ? selNodes[0]! : null;
  const selEdge = selEdges.length === 1 && selNodes.length === 0 ? selEdges[0]! : null;
  const patchNode = useCallback(
    (id: string, p: Record<string, unknown>) =>
      setNodes((ns) =>
        ns.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...p } } as MapNode) : n)),
      ),
    [setNodes],
  );
  const patchEdge = (id: string, p: Partial<MapEdge>) =>
    setEdges((es) => es.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const deleteNode = (id: string) => {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
  };

  return (
    <BoardCtx.Provider value={ctx}>
      <div
        ref={wrap}
        className={
          full
            ? "fixed inset-0 z-50 bg-background"
            : "relative h-[74vh] overflow-hidden rounded-2xl border border-border"
        }
        onDragOver={(e) => {
          if (!readOnly && e.dataTransfer.types.includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          if (readOnly) return;
          const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
          if (!f) return;
          e.preventDefault();
          const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
          void addImage(f, { x: p.x - 125, y: p.y - 60 });
        }}
      >
        {/* vinheta para dar profundidade */}
        <div className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_at_center,transparent_55%,oklch(0_0_0/0.55))]" />
        <ReactFlow
          nodes={shownNodes}
          edges={shownEdges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onNodeDoubleClick={(_, n) => {
            if (n.type === "text") return;
            const w = n.width ?? CARD_W;
            void setCenter(n.position.x + w / 2, n.position.y + 80, { zoom: 1.15, duration: 500 });
          }}
          nodeTypes={nodeTypes}
          forceColorMode="dark"
          connectionMode={ConnectionMode.Loose}
          nodesDraggable={!readOnly}
          nodesConnectable={!readOnly}
          edgesReconnectable={!readOnly}
          deleteKeyCode={readOnly ? null : ["Delete", "Backspace"]}
          minZoom={0.15}
          maxZoom={2.5}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1.1 }}
          proOptions={{ hideAttribution: true }}
          connectionLineStyle={{
            stroke: "oklch(0.85 0 0 / 0.7)",
            strokeWidth: 2,
            strokeDasharray: "5 5",
          }}
          className="!bg-[radial-gradient(circle_at_30%_20%,oklch(0.2_0.04_22/0.5),transparent_60%),linear-gradient(160deg,oklch(0.13_0.01_30),oklch(0.08_0_0))]"
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={26}
            size={1.4}
            color="oklch(1 0 0 / 0.09)"
          />
          {!selNode && (
            <MiniMap
              pannable
              zoomable
              className="!rounded-lg !border !border-white/10 !bg-black/60"
              maskColor="oklch(0 0 0 / 0.55)"
              nodeColor={(n) =>
                n.type === "card"
                  ? KINDS[kindOf((n.data as CardData).kind)].color
                  : n.type === "text"
                    ? "oklch(1 0 0 / 0.25)"
                    : `color-mix(in oklch, ${(n.data as AreaData).color} 30%, transparent)`
              }
              nodeBorderRadius={6}
            />
          )}
          <Controls
            showInteractive={false}
            className="!rounded-lg !border !border-white/10 !shadow-none"
          />

          {!readOnly && (
            <Panel position="top-left" className="!m-3">
              <div className="flex max-w-[calc(100vw-2rem)] flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-black/70 p-1.5 shadow-[0_10px_30px_-10px_black] backdrop-blur">
                {KIND_LIST.map((k) => (
                  <ToolButton
                    key={k}
                    icon={KINDS[k].icon}
                    color={KINDS[k].color}
                    label={KINDS[k].label}
                    onClick={() => addCard(k)}
                  />
                ))}
                <span className="mx-1 h-6 w-px bg-white/10" />
                <ToolButton icon={Type} label="Texto" onClick={addText} />
                <ToolButton icon={SquareDashed} label="Área" onClick={addArea} />
                <ToolButton icon={LayoutTemplate} label="Cena pronta" onClick={addSceneTemplate} />
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-white/10 hover:text-foreground">
                  {uploading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="size-3.5" />
                  )}
                  Imagem
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void addImage(f);
                    }}
                  />
                </label>
              </div>
            </Panel>
          )}
          <Panel position="top-right" className="!m-3 flex items-center gap-2">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setLocked((l) => !l)}
                title={
                  locked
                    ? "Tudo fixo: nada sai do lugar ao arrastar. Clique para destravar."
                    : "Travar a posição de tudo no mapa"
                }
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold backdrop-blur ${locked ? "border-primary/60 bg-primary/25 text-foreground" : "border-white/10 bg-black/70 text-foreground hover:border-primary/50"}`}
              >
                {locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                {locked ? "Travado" : "Travar"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFull((f) => !f)}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/70 px-2.5 py-1.5 text-xs font-semibold text-foreground backdrop-blur hover:border-primary/50"
            >
              {full ? <Minimize2 className="size-3.5" /> : <Expand className="size-3.5" />}
              {full ? "Sair (Esc)" : "Tela cheia"}
            </button>
          </Panel>

          {!readOnly && status !== "idle" && (
            <Panel position="bottom-center" className="!mb-3">
              <span className="rounded-md bg-black/60 px-2 py-1 text-[10px] text-muted-foreground backdrop-blur">
                {status === "saving"
                  ? "Salvando…"
                  : status === "saved"
                    ? "Salvo"
                    : status === "error"
                      ? "Erro ao salvar"
                      : ""}
              </span>
            </Panel>
          )}
          {nodes.length === 0 && (
            <Panel position="bottom-center" className="!mb-16">
              <div className="rounded-xl border border-white/10 bg-black/70 px-5 py-3 text-center text-sm text-muted-foreground backdrop-blur">
                {readOnly ? (
                  "Este mapa ainda está vazio."
                ) : (
                  <>
                    Comece com uma <b className="text-foreground">Cena</b> ou{" "}
                    <b className="text-foreground">Cena pronta</b>. Puxe a bolinha da borda de um
                    cartão e solte no vazio para criar outro já ligado.
                    <br />
                    Arraste ou cole (Ctrl+V) imagens direto aqui.
                  </>
                )}
              </div>
            </Panel>
          )}
        </ReactFlow>

        {selNode && (
          <Inspector
            node={selNode}
            readOnly={readOnly}
            onPatch={(p) => patchNode(selNode.id, p)}
            onDelete={() => deleteNode(selNode.id)}
            onClose={() => select([])}
            onAddChild={(kind) => {
              const base = selNode.position;
              const n = addCard(
                kind,
                {},
                { x: base.x + 300, y: base.y + (childMap.get(selNode.id) ?? 0) * 40 },
              );
              setEdges((es) => [
                ...es,
                {
                  id: uid(),
                  source: selNode.id,
                  target: n.id,
                  sourceHandle: "r",
                  targetHandle: "l",
                },
              ]);
            }}
          />
        )}
        {selEdge && !readOnly && (
          <aside className="absolute bottom-4 right-4 z-10 w-72 space-y-2 rounded-xl border border-white/10 bg-black/80 p-3 shadow-[0_20px_50px_-20px_black] backdrop-blur">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              Ligação
            </div>
            <input
              autoFocus
              value={typeof selEdge.label === "string" ? selEdge.label : ""}
              onChange={(e) => patchEdge(selEdge.id, { label: e.target.value })}
              placeholder="Texto na ligação (ex.: se falharem)"
              className="w-full rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-foreground focus:border-primary/50 focus:outline-none"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={!!selEdge.data?.dashed}
                  onChange={(e) => patchEdge(selEdge.id, { data: { dashed: e.target.checked } })}
                />
                Tracejada (caminho opcional)
              </label>
              <button
                type="button"
                onClick={() => setEdges((es) => es.filter((e) => e.id !== selEdge.id))}
                className="rounded-md p-1.5 text-muted-foreground hover:text-destructive"
                aria-label="Apagar ligação"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          </aside>
        )}
      </div>
    </BoardCtx.Provider>
  );
}

function ToolButton({
  icon: Icon,
  label,
  color,
  onClick,
}: {
  icon: ComponentType<{ className?: string; style?: React.CSSProperties }>;
  label: string;
  color?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Adicionar ${label.toLowerCase()}`}
      className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
    >
      <Icon className="size-3.5" style={color ? { color } : {}} />
      <span className="hidden 2xl:inline">{label}</span>
    </button>
  );
}

function Inspector({
  node,
  readOnly,
  onPatch,
  onDelete,
  onClose,
  onAddChild,
}: {
  node: MapNode;
  readOnly: boolean;
  onPatch: (p: Record<string, unknown>) => void;
  onDelete: () => void;
  onClose: () => void;
  onAddChild: (k: Kind) => void;
}) {
  const [busy, setBusy] = useState(false);
  const field =
    "w-full rounded-md border border-white/10 bg-black/40 px-2.5 py-1.5 text-sm text-foreground focus:border-primary/50 focus:outline-none";
  const shell =
    "scrollbar-thin-dark absolute bottom-3 right-3 top-16 z-20 flex w-[min(22rem,calc(100%-1.5rem))] flex-col gap-3 overflow-y-auto rounded-2xl border border-white/10 bg-[linear-gradient(170deg,oklch(0.18_0.01_40/0.95),oklch(0.11_0.005_40/0.97))] p-4 shadow-[0_30px_80px_-30px_black] backdrop-blur-md animate-[fm-rise_.25s_ease-out]";

  const close = (
    <button
      type="button"
      onClick={onClose}
      className="rounded-md p-1 text-muted-foreground hover:text-foreground"
      aria-label="Fechar"
    >
      <X className="size-4" />
    </button>
  );

  if (node.type === "area") {
    return (
      <aside className={shell}>
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          Área {close}
        </div>
        {readOnly ? (
          <div className="font-display text-xl font-bold" style={{ color: node.data.color }}>
            {node.data.title}
          </div>
        ) : (
          <>
            <input
              className={field}
              value={node.data.title}
              onChange={(e) => onPatch({ title: e.target.value })}
              placeholder="Nome da área (ex.: Mansão, Ato 1)"
            />
            <div className="flex gap-2">
              {AREA_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onPatch({ color: c })}
                  className="size-7 rounded-full ring-offset-2 ring-offset-black"
                  style={{
                    background: c,
                    boxShadow: node.data.color === c ? `0 0 0 2px ${c}` : undefined,
                  }}
                  aria-label="Cor da área"
                />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Arraste pela barra do título: os cartões dentro dela vão junto. Puxe os cantos para
              mudar o tamanho. Arrastar o fundo da área move só a câmera.
            </p>
            <LockToggle on={!!node.data.locked} onChange={(v) => onPatch({ locked: v })} />
            <DeleteButton onDelete={onDelete} />
          </>
        )}
      </aside>
    );
  }

  if (node.type === "text") {
    return (
      <aside className={shell}>
        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          Texto livre {close}
        </div>
        <textarea
          autoFocus={!node.data.text}
          className={`${field} min-h-32 resize-y leading-relaxed`}
          value={node.data.text}
          onChange={(e) => onPatch({ text: e.target.value })}
          placeholder="Escreva qualquer coisa solta no mapa…"
        />
        <div className="flex gap-1">
          {(Object.keys(TEXT_SIZES) as TextSize[]).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => onPatch({ size: sz })}
              className={`flex-1 rounded-md border px-2 py-1 text-xs font-bold ${node.data.size === sz ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
            >
              {TEXT_SIZES[sz].label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {TEXT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onPatch({ color: c })}
              className="size-7 rounded-full"
              style={{
                background: c,
                boxShadow: node.data.color === c ? `0 0 0 2px black, 0 0 0 4px ${c}` : undefined,
              }}
              aria-label="Cor do texto"
            />
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Dica: duplo clique no texto para escrever direto no mapa. Puxe a borda direita para
          alargar.
        </p>
        <LockToggle on={!!node.data.locked} onChange={(v) => onPatch({ locked: v })} />
        <DeleteButton onDelete={onDelete} />
      </aside>
    );
  }

  const k = KINDS[node.data.kind];
  const Icon = k.icon;
  async function upload(f: File) {
    setBusy(true);
    try {
      onPatch({ image: await uploadImage(f, "mapas") });
    } catch (e) {
      alert(e instanceof Error ? e.message : "Não foi possível enviar a imagem.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside
      className={shell}
      style={{ borderColor: `color-mix(in oklch, ${k.color} 40%, transparent)` }}
    >
      <div className="flex items-center justify-between">
        <span
          className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em]"
          style={{ color: k.color }}
        >
          <Icon className="size-3.5" /> {k.label}
        </span>
        {close}
      </div>
      {node.data.image && (
        <div className="relative overflow-hidden rounded-lg">
          <img src={node.data.image} alt="" className="max-h-56 w-full object-cover" />
          {!readOnly && (
            <button
              type="button"
              onClick={() => onPatch({ image: undefined })}
              className="absolute right-1.5 top-1.5 rounded-md bg-black/70 p-1 text-muted-foreground hover:text-destructive"
              aria-label="Tirar imagem"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      )}
      {readOnly ? (
        <>
          <h3 className="font-display text-xl font-bold text-foreground">
            {node.data.title || "Sem título"}
          </h3>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85">
            {node.data.text}
          </p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {KIND_LIST.map((kk) => {
              const KI = KINDS[kk].icon;
              const on = kk === node.data.kind;
              return (
                <button
                  key={kk}
                  type="button"
                  onClick={() => onPatch({ kind: kk })}
                  title={KINDS[kk].label}
                  className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold ${on ? "text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
                  style={
                    on
                      ? {
                          borderColor: KINDS[kk].color,
                          background: `color-mix(in oklch, ${KINDS[kk].color} 18%, transparent)`,
                        }
                      : undefined
                  }
                >
                  <KI className="size-3" style={{ color: KINDS[kk].color }} /> {KINDS[kk].label}
                </button>
              );
            })}
          </div>
          <input
            autoFocus={!node.data.title}
            className={`${field} font-display text-base font-bold`}
            value={node.data.title}
            onChange={(e) => onPatch({ title: e.target.value })}
            placeholder="Título"
          />
          <textarea
            className={`${field} min-h-40 resize-y leading-relaxed`}
            value={node.data.text}
            onChange={(e) => onPatch({ text: e.target.value })}
            placeholder="Descrição, falas, o que acontece, testes, recompensas…"
          />
          <div className="flex gap-2">
            <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-white/10 px-2 py-1.5 text-xs text-muted-foreground hover:border-primary/50 hover:text-foreground">
              {busy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
              {node.data.image ? "Trocar imagem" : "Pôr imagem"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void upload(f);
                }}
              />
            </label>
          </div>
          <input
            className={`${field} text-xs`}
            placeholder="…ou cole o link de uma imagem"
            onKeyDown={(e) => {
              const v = e.currentTarget.value.trim();
              if (e.key === "Enter" && /^https?:\/\//.test(v)) {
                onPatch({ image: v });
                e.currentTarget.value = "";
              }
            }}
          />
          <div>
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Ligar um novo cartão
            </div>
            <div className="flex flex-wrap gap-1">
              {KIND_LIST.map((kk) => {
                const KI = KINDS[kk].icon;
                return (
                  <button
                    key={kk}
                    type="button"
                    onClick={() => onAddChild(kk)}
                    title={`Novo ${KINDS[kk].label.toLowerCase()} ligado a este`}
                    className="flex items-center gap-1 rounded-md border border-dashed border-white/15 px-1.5 py-1 text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    <Plus className="size-2.5" />
                    <KI className="size-3" style={{ color: KINDS[kk].color }} />
                  </button>
                );
              })}
            </div>
          </div>
          <LockToggle on={!!node.data.locked} onChange={(v) => onPatch({ locked: v })} />
          <DeleteButton onDelete={onDelete} />
        </>
      )}
    </aside>
  );
}

function LockToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={`flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs ${on ? "border-primary/60 bg-primary/15 text-foreground" : "border-white/10 text-muted-foreground hover:text-foreground"}`}
    >
      {on ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
      {on ? "Posição fixa (clique para soltar)" : "Fixar posição"}
    </button>
  );
}

function DeleteButton({ onDelete }: { onDelete: () => void }) {
  return (
    <button
      type="button"
      onClick={onDelete}
      className="mt-auto flex items-center justify-center gap-1.5 rounded-md border border-white/10 px-2 py-1.5 text-xs text-muted-foreground hover:border-destructive/50 hover:text-destructive"
    >
      <Trash2 className="size-3.5" /> Apagar
    </button>
  );
}
