import { randomUUID } from "~/lib/utils";
import { arrange, blockAt, type Block, type Diagram } from "./diagram";

function quote(label: string) {
  return /[",→]|->| - /.test(label) ? JSON.stringify(label) : label;
}

// A repeated label must not collapse two different canvas blocks into one.
export function outlineOf(d: Diagram, untitled: string) {
  const aliases = new Map<string, Block>();
  const names = new Map<string, string>();
  for (const b of d.blocks) {
    const label = b.text || untitled;
    let name = label;
    for (let suffix = 2; aliases.has(name); suffix++) name = label + " " + suffix;
    aliases.set(name, b);
    names.set(b.id, quote(name));
  }
  const rows: { b: Block; depth: number }[] = [];
  const printed = new Set<string>();
  const inherited = new Set<string>();
  const visit = (b: Block, depth: number) => {
    rows.push({ b, depth });
    printed.add(b.id);
    for (const edge of d.edges) {
      if (edge.extra || edge.from !== b.id || printed.has(edge.to)) continue;
      const child = d.blocks.find((n) => n.id === edge.to);
      if (!child || (child.column !== undefined && child.column !== depth + 1)) continue;
      inherited.add(edge.id);
      visit(child, depth + 1);
    }
  };
  for (const b of d.blocks)
    if (!printed.has(b.id) && (b.column === 0 || !d.edges.some((e) => e.to === b.id))) visit(b, 0);
  for (const b of d.blocks) if (!printed.has(b.id)) visit(b, 0);
  const text = rows
    .map(({ b, depth }) => {
      const links = d.edges
        .filter((e) => e.from === b.id && !inherited.has(e.id))
        .map((e) => names.get(e.to));
      return (
        "  ".repeat(depth) +
        names.get(b.id) +
        (b.description ? " - " + quote(b.description) : "") +
        (links.length ? " -> " + links.join(", ") : "")
      );
    })
    .join("\n");
  return { text, aliases, original: d };
}

function splitRow(line: string) {
  let label = "",
    description = "",
    quoted = false;
  const links: string[] = [];
  let field: "label" | "description" | "link" = "label";
  let value = "";
  const flush = () => {
    if (field === "label") label = value.trim();
    else if (field === "description") description = value.trim();
    else if (value.trim()) links.push(value.trim());
    value = "";
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted && c === "\\" && i + 1 < line.length) {
      value += line[++i];
      continue;
    }
    if (c === '"') {
      quoted = !quoted;
      continue;
    }
    if (!quoted && (c === "→" || line.startsWith("->", i) || (field === "link" && c === ","))) {
      flush();
      field = "link";
      if (c === "-") i++;
    } else if (!quoted && field === "label" && line.startsWith(" - ", i)) {
      flush();
      field = "description";
      i += 2;
    } else value += c;
  }
  flush();
  return { label, description, links };
}

export function readOutline(source: string, base: ReturnType<typeof outlineOf>, ink: number) {
  const rows = source.split("\n").flatMap((line) => {
    const row = splitRow(line.trim());
    const indent = line.match(/^\s*/)?.[0].replaceAll("\t", "  ").length ?? 0;
    return row.label ? [{ ...row, indent }] : [];
  });
  const names = new Set(rows.map((r) => r.label));
  const removed = Array.from(base.aliases).filter(([name]) => !names.has(name));
  const added = rows.filter((r) => !base.aliases.has(r.label));
  const stack: { indent: number; id: string }[] = [];
  const blocks: Block[] = [];
  const ids = new Map<string, string>();
  const edges: Diagram["edges"][number][] = [];
  const addWire = (from: string, to: string, extra = false) => {
    if (from === to || edges.some((e) => e.from === from && e.to === to)) return;
    const kept = base.original.edges.find((e) => e.from === from && e.to === to);
    edges.push({
      id: kept?.id ?? randomUUID(),
      from,
      to,
      extra,
      route: kept?.route,
      label: kept?.label,
      ink: kept?.ink ?? blocks.find((b) => b.id === from)?.ink ?? ink,
    });
  };
  for (const row of rows) {
    while (stack.length && stack.at(-1)!.indent >= row.indent) stack.pop();
    const same = ids.has(row.label) ? undefined : base.aliases.get(row.label);
    const rename = removed.length === added.length ? removed[added.indexOf(row)]?.[1] : undefined;
    const b =
      same ??
      (rename
        ? { ...rename, text: row.label, handwriting: [] }
        : blockAt({ x: 0, y: 0 }, ink, row.label));
    blocks.push({ ...b, column: stack.length, description: row.description });
    if (!ids.has(row.label)) ids.set(row.label, b.id);
    const parent = stack.at(-1);
    if (parent) addWire(parent.id, b.id);
    stack.push({ id: b.id, indent: row.indent });
  }
  // Extra arrows are resolved only after placing the rows. They can point
  // backward, forward or across a branch without changing indentation.
  const missing = new Set<string>();
  rows.forEach((row, i) => {
    for (const name of row.links) {
      const target = ids.get(name);
      if (target) addWire(blocks[i]!.id, target, true);
      else missing.add(name);
    }
  });
  const diagram = arrange({
    ...base.original,
    blocks,
    edges,
    groups: base.original.groups.filter((g) => blocks.some((b) => b.group === g.id)),
  });
  return { diagram, missing: [...missing] };
}
