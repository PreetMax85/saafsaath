import { faceSvg } from "@/lib/art";

const GROUND = ["#0b4aa8", "#b3261a", "#0b6b50", "#6b35a0", "#8a4b00"];
export const groundFor = (name: string) => GROUND[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % GROUND.length];

/** The face someone picked, or their initial. We never guess what a person looks like. */
export function Avatar({ name, face, size = 44 }: { name: string; face: string | null; size?: number }) {
  if (face) return <span className="shrink-0" aria-hidden dangerouslySetInnerHTML={{ __html: faceSvg(face, size) }} />;
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-bold leading-none text-white" style={{ width: size, height: size, background: groundFor(name), fontSize: size * 0.46, paddingTop: size * 0.06 }}>{[...name][0]?.toUpperCase()}</span>;
}
