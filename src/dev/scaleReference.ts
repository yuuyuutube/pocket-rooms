/** Development-only mannequin: 72 px tall, two 36 px head units. */
import { ENGINE } from '../engine/config';
import { MY_FIRST_ROOM } from '../content/furniture/my-first-room';
import { renderModel } from '../art/models';

export const CHARACTER_HEIGHT = 1.5;

/** Two-head mannequin, feet centre at (0, 0), 72 world px tall. */
export const FIGURE_SVG = `<g><ellipse cx="0" cy="1" rx="15" ry="4" fill="#344a4622"/>
    <path d="M-10 -13h9v12h-11Z M1 -13h9l2 12H1Z" fill="#57677d"/>
    <path d="M-13 -32Q0 -39 13 -32l3 20h-32Z" fill="#567f90"/>
    <path d="M-12 -30q-8 4 -8 15q1 5 6 2l5 -15M12 -30q8 4 8 15q-1 5 -6 2l-5 -15" fill="#e9bd96"/>
    <path d="M-13 -4h12v4h-14ZM1 -4h12l2 4H1Z" fill="#354659"/>
    <circle cx="0" cy="-54" r="18" fill="#e9bd96"/>
    <path d="M-18 -53Q-21 -72 0 -72Q21 -72 18 -51l-7 -10q-11 10 -29 8Z" fill="#695047"/>
    <circle cx="-6" cy="-52" r="1.5" fill="#58433c"/><circle cx="6" cy="-52" r="1.5" fill="#58433c"/>
    <ellipse cx="-10" cy="-47" rx="3" ry="1.6" fill="#db8f80"/><ellipse cx="10" cy="-47" rx="3" ry="1.6" fill="#db8f80"/>
    </g>`;

export function scaleReferenceSvg(id: string): string {
  const def = MY_FIRST_ROOM.find((d) => d.id === id)!;
  if (def.art.kind !== 'procedural') return '';
  const art = renderModel(def.art.model, def.variants[0]?.params ?? {}, 0);
  const x = art.anchorX + 44;
  const left = -32, right = x + art.width - art.anchorX + 12;
  const top = Math.min(-CHARACTER_HEIGHT * ENGINE.zPx - 8, -art.anchorY - 8);
  const grid = `<path d="M${x-48} 0l48 -24 48 24 -48 24Z" fill="#e2e8e2"/><path d="M-24 0l24 -12 24 12 -24 12Z" fill="#e2e8e2"/>`;
  // Head: -72..-36. Body, including shoes: -36..0. No game character is installed.
  const figure = FIGURE_SVG;
  const furniture = art.svg.replace('<svg ', `<svg x="${x-art.anchorX}" y="${-art.anchorY}" `);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${right-left} ${30-top}" width="${right-left}" height="${30-top}">${grid}${figure}${furniture}</svg>`;
}
