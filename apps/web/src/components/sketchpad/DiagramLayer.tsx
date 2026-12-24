import { useRef } from "react";
import { useGT } from "gt-react";
import { Input } from "../ui/input";
import { wire, type Palette } from "./scene";
import type { Camera } from "./sketch";
import type { DiagramTools } from "./useDiagram";

export function DiagramLayer({ tools, palette }: { tools: DiagramTools; palette: Palette }) {
  const { drawing, selection, box, gesture, highlighted, pen } = tools;
  const { colors, paper } = palette;
  const gt = useGT();
  return (
    <g
      fontSize={14}
      fontFamily="system-ui"
      fontWeight={500}
      dominantBaseline="central"
      pointerEvents={pen ? "none" : "visiblePainted"}
    >
      {drawing.groups.map((g) => {
        const r = g.box,
          color = colors[g.ink]!;
        return (
          <g key={g.id} data-part={g.id} data-group="" className={pen ? undefined : "cursor-move"}>
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.height}
              rx="12"
              fill={color + "09"}
              stroke={selection.includes(g.id) ? color : color + "88"}
              strokeWidth={selection.includes(g.id) ? 2 : 1.25}
              strokeDasharray="5 5"
            />
            <text x={g.label.x} y={g.label.y} fontSize={13} fill={color}>
              {g.text}
            </text>
          </g>
        );
      })}
      {drawing.edges.map((e) => (
        <g key={e.id} data-part={e.id} data-edge="" className={pen ? undefined : "cursor-pointer"}>
          <path d={e.path} stroke="transparent" strokeWidth="14" />
          <path
            d={e.path}
            stroke={colors[e.ink]}
            strokeWidth={selection.includes(e.id) ? 3.5 : 1.8}
          />
        </g>
      ))}
      {drawing.blocks.map((b) => {
        const r = b.box,
          color = colors[b.ink]!,
          selected = selection.includes(b.id) || highlighted === b.id;
        return (
          <g
            key={b.id}
            data-part={b.id}
            data-block={b.note ? "note" : "block"}
            className={pen ? undefined : "cursor-move"}
          >
            {selected ? (
              <rect
                x={r.x - 4}
                y={r.y - 4}
                width={r.width + 8}
                height={r.height + 8}
                rx={b.note ? 8 : 13}
                stroke={color}
                strokeOpacity=".55"
                strokeWidth="1"
              />
            ) : null}
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.height}
              rx={b.note ? 4 : 9}
              fill={paper}
            />
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.height}
              rx={b.note ? 4 : 9}
              fill={color + (b.note ? "0e" : "1c")}
              stroke={b.note ? "none" : color}
              strokeWidth="1.5"
            />
            {b.note ? (
              <path d={`M${r.x} ${r.y + 4} v${r.height - 8}`} stroke={color} strokeWidth="3" />
            ) : null}
            {b.writing ? (
              <g transform={`translate(${b.writing.x} ${b.writing.y}) scale(${b.writing.scale})`}>
                {b.writing.marks.map((m) => (
                  <path key={m.id} d={m.path} stroke={colors[m.ink]} strokeWidth={m.width} />
                ))}
              </g>
            ) : null}
            {r.texts.map((line) => (
              <text
                key={line.y}
                x={line.small || b.note ? r.x + 14 : b.x}
                y={line.y}
                fontWeight={line.small ? 400 : 600}
                fontSize={line.small ? 12 : 13}
                textAnchor={line.small || b.note ? "start" : "middle"}
                fill={line.small ? colors[0] + "b5" : color}
              >
                {line.value}
              </text>
            ))}
            {!b.note || selected
              ? b.sockets.map((p) => {
                  const side = p.side;
                  if (pen && (p.id === "in" || p.id === "out")) return null;
                  return (
                    <g
                      key={p.id}
                      data-port={side}
                      data-part={b.id}
                      transform={`translate(${p.x} ${p.y})`}
                      className={pen ? undefined : "group/port cursor-crosshair"}
                    >
                      <title>{gt`Click to add a connected block or drag to connect`}</title>
                      <circle r="10" fill="transparent" />
                      <circle
                        r={selected ? 6 : 4}
                        fill={paper}
                        stroke={color}
                        strokeWidth="1.5"
                        className="group-hover/port:fill-accent"
                      />
                      {selected ? (
                        <path d="M-2.5 0H2.5 M0 -2.5V2.5" stroke={color} strokeWidth="1.25" />
                      ) : null}
                    </g>
                  );
                })
              : null}
          </g>
        );
      })}
      {drawing.captions.map((c) => (
        <text
          key={c.id}
          data-edge-label=""
          data-part={c.id}
          className={pen ? undefined : "cursor-text"}
          x={c.at.x}
          y={c.at.y}
          textAnchor="middle"
          fontSize={12}
          fill={colors[c.ink]}
        >
          {c.lines.map((line) => (
            <tspan key={line.y} x={c.at.x} y={line.y}>
              {line.value}
            </tspan>
          ))}
        </text>
      ))}
      {box ? (
        <rect
          {...box}
          fill={colors[1] + "1a"}
          stroke={colors[1]}
          strokeDasharray="4 3"
          pointerEvents="none"
        />
      ) : null}
      {gesture?.kind === "wire" ? (
        <path
          d={wire(gesture.start, gesture.at, gesture.side)}
          stroke={colors[gesture.source.ink]}
          strokeWidth={2}
          strokeDasharray="5 4"
          pointerEvents="none"
        />
      ) : null}
    </g>
  );
}

export function LabelEditor({
  editor,
  camera,
  focus,
}: {
  editor: NonNullable<DiagramTools["editor"]>;
  camera: Camera;
  focus: () => void;
}) {
  const gt = useGT();
  const title = useRef<HTMLInputElement>(null);
  const description = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  return (
    <div
      className="absolute z-10 w-56 -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background shadow-md"
      style={{
        left: `clamp(7.1rem,calc(50% + ${camera.x + editor.at.x * camera.scale}px),calc(100% - 7.1rem))`,
        top: `clamp(2rem,calc(50% + ${camera.y + editor.at.y * camera.scale}px),calc(100% - 2rem))`,
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        if (cancelled.current) editor.close();
        else editor.close(title.current?.value, description.current?.value);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape" || e.key === "Enter") {
          e.preventDefault();
          cancelled.current = e.key === "Escape";
          focus();
        }
      }}
    >
      <Input
        nativeInput
        autoFocus
        ref={title}
        size="sm"
        aria-label={editor.arrow ? gt`Arrow label` : gt`Edit label`}
        placeholder={editor.arrow ? gt`Arrow label` : undefined}
        defaultValue={editor.text}
        maxLength={editor.maxLength}
        className="text-center"
        onFocus={(e) => e.currentTarget.select()}
      />
      {editor.description !== undefined ? (
        <Input
          nativeInput
          ref={description}
          size="sm"
          aria-label={gt`Description`}
          placeholder={gt`Description`}
          maxLength={140}
          defaultValue={editor.description}
        />
      ) : null}
    </div>
  );
}
